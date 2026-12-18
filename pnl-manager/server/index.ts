interface D1Result<T = Record<string, unknown>> { results?: T[]; success: boolean }
interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run(): Promise<D1Result>;
}
interface D1Database { prepare(sql: string): D1Statement }
interface Env { DB: D1Database; GOOGLE_CLIENT_ID?: string; APP_ORIGIN?: string }
interface UserRow { id: string; email: string }
const SESSION_SECONDS = 60 * 60 * 24 * 14;
const encoder = new TextEncoder();
const json = (data: unknown, status = 200, headers: HeadersInit = {}) => {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("content-type", "application/json; charset=utf-8");
  responseHeaders.set("cache-control", "no-store");
  return new Response(JSON.stringify(data), { status, headers: responseHeaders });
};
const randomId = () => crypto.randomUUID();
const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, "0")).join("");
const digest = async (value: string) => hex(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
const cookieValue = (request: Request) => request.headers.get("cookie")?.split(";").map(v => v.trim()).find(v => v.startsWith("mt_session="))?.slice(11) ?? "";
const bearerValue = (request: Request) => { const value = request.headers.get("authorization") ?? ""; return value.toLowerCase().startsWith("bearer ") ? value.slice(7).trim() : ""; };
const cookie = (value: string, maxAge: number) => `mt_session=${value}; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=${maxAge}`;
const validEmail = (s: string) => s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
async function passwordHash(password: string, salt = crypto.getRandomValues(new Uint8Array(16))) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 100000 }, key, 256);
  return `pbkdf2$${hex(salt.buffer)}$${hex(bits)}`;
}
async function verifyPassword(password: string, stored: string) {
  const [scheme, saltHex, expected] = stored.split("$");
  if (scheme !== "pbkdf2" || !saltHex || !expected) return false;
  const salt = new Uint8Array(saltHex.match(/.{2}/g)!.map(x => parseInt(x, 16)));
  const actual = await passwordHash(password, salt);
  return actual === `pbkdf2$${saltHex}$${expected}`;
}
async function createSession(db: D1Database, userId: string) {
  const token = `${randomId()}.${randomId()}`;
  const tokenHash = await digest(token);
  const expiresAt = new Date(Date.now() + SESSION_SECONDS * 1000).toISOString();
  await db.prepare("INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)").bind(tokenHash,userId,expiresAt).run();
  return token;
}
async function authenticatedUser(request: Request, db: D1Database): Promise<UserRow | null> {
  const token = bearerValue(request) || cookieValue(request);
  if (!token || token.length > 160) return null;
  const row = await db.prepare("SELECT u.id,u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?").bind(await digest(token),new Date().toISOString()).first<UserRow>();
  return row;
}
async function body(request: Request) {
  try { return await request.json() as Record<string, unknown>; } catch { return null; }
}
function cors(request: Request, env: Env) {
  const origin = request.headers.get("origin");
  const allowed = env.APP_ORIGIN;
  const headers = new Headers();
  const trustedPagesOrigin = !!origin && /^https:\/\/([a-z0-9-]+\.)?maetrade\.pages\.dev$/i.test(origin);
  if (origin && ((allowed && origin === allowed) || trustedPagesOrigin)) {
    headers.set("access-control-allow-origin", allowed);
    headers.set("access-control-allow-credentials", "true");
    headers.set("vary", "Origin");
  }
  headers.set("access-control-allow-methods", "GET,POST,PUT,DELETE,OPTIONS");
  headers.set("access-control-allow-headers", "content-type, authorization");
  headers.set("access-control-max-age", "86400");
  return headers;
}
async function handle(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const headers = cors(request, env);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method === "GET" && url.pathname === "/api/health") return json({ ok: true, service: "maetrade-api", version: "0.1.0" },200,headers);
  if (request.method === "POST" && url.pathname === "/api/auth/register") {
    const input = await body(request);
    const email = typeof input?.email === "string" ? input.email.trim().toLowerCase() : "";
    const password = typeof input?.password === "string" ? input.password : "";
    if (!validEmail(email) || password.length < 12 || password.length > 128) return json({ error: "Use a valid email and a password of 12-128 characters." },400,headers);
    const existing = await env.DB.prepare("SELECT id FROM users WHERE email=?").bind(email).first<{id:string}>();
    if (existing) return json({ error: "Unable to create account with those details." },409,headers);
    const userId = randomId();
    const hash = await passwordHash(password);
    try {
      await env.DB.prepare("INSERT INTO users (id,email) VALUES (?,?)").bind(userId,email).run();
      await env.DB.prepare("INSERT INTO auth_identities (id,user_id,provider,subject,password_hash) VALUES (?,?,?,?,?)").bind(randomId(),userId,"email",email,hash).run();
    } catch { return json({ error: "Unable to create account with those details." },409,headers); }
    const token = await createSession(env.DB,userId);
    return json({ user: { id:userId,email }, token },201,{...Object.fromEntries(headers), "set-cookie":cookie(token,SESSION_SECONDS)});
  }
  if (request.method === "POST" && url.pathname === "/api/auth/login") {
    const input = await body(request);
    const email = typeof input?.email === "string" ? input.email.trim().toLowerCase() : "";
    const password = typeof input?.password === "string" ? input.password : "";
    const identity = await env.DB.prepare("SELECT u.id,u.email,i.password_hash FROM auth_identities i JOIN users u ON u.id=i.user_id WHERE i.provider='email' AND i.subject=?").bind(email).first<UserRow & {password_hash:string}>();
    if (!identity?.password_hash || !await verifyPassword(password,identity.password_hash)) return json({ error: "Invalid email or password." },401,headers);
    const token = await createSession(env.DB,identity.id);
    return json({ user:{id:identity.id,email:identity.email}, token },200,{...Object.fromEntries(headers),"set-cookie":cookie(token,SESSION_SECONDS)});
  }
  if (request.method === "POST" && url.pathname === "/api/auth/google") {
    if (!env.GOOGLE_CLIENT_ID) return json({ error:"Google sign-in is not configured." },503,headers);
    const input = await body(request);
    const credential = typeof input?.credential === "string" ? input.credential : "";
    if (!credential || credential.length > 10000) return json({error:"Invalid Google credential."},400,headers);
    const response = await fetch("https://oauth2.googleapis.com/tokeninfo?id_token="+encodeURIComponent(credential));
    if (!response.ok) return json({error:"Google credential verification failed."},401,headers);
    const claims = await response.json() as {aud?:string;sub?:string;email?:string;email_verified?:string};
    if (claims.aud !== env.GOOGLE_CLIENT_ID || !claims.sub || !claims.email || claims.email_verified !== "true" || !validEmail(claims.email)) return json({error:"Google credential is not valid for this application."},401,headers);
    const email = claims.email.toLowerCase();
    let identity = await env.DB.prepare("SELECT u.id,u.email FROM auth_identities i JOIN users u ON u.id=i.user_id WHERE i.provider='google' AND i.subject=?").bind(claims.sub).first<UserRow>();
    if (!identity) {
      const existing = await env.DB.prepare("SELECT id,email FROM users WHERE email=?").bind(email).first<UserRow>();
      const userId = existing?.id ?? randomId();
      try {
        if (!existing) await env.DB.prepare("INSERT INTO users (id,email) VALUES (?,?)").bind(userId,email).run();
        await env.DB.prepare("INSERT INTO auth_identities (id,user_id,provider,subject,password_hash) VALUES (?,?, 'google', ?, NULL)").bind(randomId(),userId,claims.sub).run();
      } catch { return json({error:"Unable to link Google identity safely. Sign in with your existing method first."},409,headers); }
      identity = {id:userId,email};
    }
    const token = await createSession(env.DB,identity.id);
    return json({user:identity},200,{...Object.fromEntries(headers),"set-cookie":cookie(token,SESSION_SECONDS)});
  }
  if (request.method === "GET" && url.pathname === "/api/auth/me") {
    const user = await authenticatedUser(request,env.DB);
    return user ? json({user},200,headers) : json({error:"Unauthenticated"},401,headers);
  }
  if (request.method === "POST" && url.pathname === "/api/auth/logout") {
    const token = bearerValue(request) || cookieValue(request);
    if (token) await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(await digest(token)).run();
    return json({ok:true},200,{...Object.fromEntries(headers),"set-cookie":cookie("",0)});
  }
  if (url.pathname.startsWith("/api/")) {
    const user = await authenticatedUser(request,env.DB);
    if (!user) return json({error:"Unauthenticated"},401,headers);
    if (request.method === "GET" && url.pathname === "/api/accounts") {
      const result = await env.DB.prepare("SELECT id,name,broker,currency,initial_balance,created_at FROM trading_accounts WHERE user_id=? ORDER BY created_at DESC").bind(user.id).all();
      return json({accounts:result.results ?? []},200,headers);
    }
    if (request.method === "POST" && url.pathname === "/api/accounts") {
      const input = await body(request);
      const name = typeof input?.name === "string" ? input.name.trim() : "";
      const broker = typeof input?.broker === "string" ? input.broker.trim().slice(0,80) : "";
      const currency = typeof input?.currency === "string" ? input.currency : "";
      const balance = typeof input?.initialBalance === "number" ? input.initialBalance : 0;
      if (!name || name.length > 80 || !["USD","USC","IDR","EUR"].includes(currency) || !Number.isFinite(balance) || balance < 0) return json({error:"Invalid account fields."},400,headers);
      const id = randomId();
      await env.DB.prepare("INSERT INTO trading_accounts (id,user_id,name,broker,currency,initial_balance) VALUES (?,?,?,?,?,?)").bind(id,user.id,name,broker,currency,balance).run();
      return json({account:{id,name,broker,currency,initial_balance:balance}},201,headers);
    }

    if (request.method === "GET" && url.pathname === "/api/trades") {
      const accountId = url.searchParams.get("accountId");
      if (!accountId || accountId.length > 100) return json({error:"accountId is required."},400,headers);
      const result = await env.DB.prepare("SELECT id,account_id AS accountId,symbol,side,status,opened_at AS openedAt,closed_at AS closedAt,entry_price AS entryPrice,exit_price AS exitPrice,volume,gross_pnl AS grossPnl,commission,swap,other_fees AS otherFees,risk_amount AS riskAmount,notes,source,external_id AS externalId FROM trades WHERE user_id=? AND account_id=? ORDER BY opened_at DESC LIMIT 5000").bind(user.id,accountId).all();
      return json({trades:result.results ?? []},200,headers);
    }
    if (request.method === "POST" && url.pathname === "/api/trades") {
      const input = await body(request);
      const accountId = typeof input?.accountId === "string" ? input.accountId : "";
      const symbol = typeof input?.symbol === "string" ? input.symbol.trim().toUpperCase() : "";
      const side = input?.side, status = input?.status, source = input?.source;
      const openedAt = typeof input?.openedAt === "string" ? input.openedAt : "";
      const closedAt = typeof input?.closedAt === "string" ? input.closedAt : null;
      const entry = input?.entryPrice, exit = input?.exitPrice, volume = input?.volume, gross = input?.grossPnl;
      const commission = input?.commission ?? 0, swap = input?.swap ?? 0, fees = input?.otherFees ?? 0, risk = input?.riskAmount ?? null;
      const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
      if (!accountId || !symbol || symbol.length>32 || !["BUY","SELL"].includes(String(side)) || !["OPEN","CLOSED"].includes(String(status)) || !["MANUAL","IMPORT"].includes(String(source)) || !Number.isFinite(Date.parse(openedAt)) || !finite(entry) || entry<=0 || !finite(volume) || volume<=0 || !finite(commission) || commission<0 || !finite(swap) || !finite(fees) || fees<0 || (risk!==null && (!finite(risk)||risk<=0))) return json({error:"Invalid trade fields."},400,headers);
      const closed = status === "CLOSED";
      if (closed !== (Boolean(closedAt) && finite(exit) && exit>0 && finite(gross))) return json({error:"Closed trades require close time, exit price, and gross P&L; open trades must not contain them."},400,headers);
      const owner = await env.DB.prepare("SELECT id FROM trading_accounts WHERE id=? AND user_id=?").bind(accountId,user.id).first<{id:string}>();
      if (!owner) return json({error:"Account not found."},404,headers);
      const id = typeof input?.id === "string" && input.id.length<=100 ? input.id : randomId();
      const notes = typeof input?.notes === "string" ? input.notes.slice(0,2000) : "";
      const externalId = typeof input?.externalId === "string" ? input.externalId.slice(0,160) : null;
      try {
        await env.DB.prepare("INSERT INTO trades (id,user_id,account_id,external_id,symbol,side,status,opened_at,closed_at,entry_price,exit_price,volume,gross_pnl,commission,swap,other_fees,risk_amount,notes,source) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(id,user.id,accountId,externalId,symbol,side,status,new Date(openedAt).toISOString(),closed?new Date(closedAt!).toISOString():null,entry,closed?exit:null,volume,closed?gross:null,commission,swap,fees,risk,notes,source).run();
      } catch { return json({error:"Trade could not be saved. Check duplicate IDs and required fields."},409,headers); }
      return json({id},201,headers);
    }
    if (request.method === "DELETE" && url.pathname.startsWith("/api/trades/")) {
      const id = decodeURIComponent(url.pathname.slice("/api/trades/".length));
      const result = await env.DB.prepare("DELETE FROM trades WHERE id=? AND user_id=?").bind(id,user.id).run();
      return json({deleted:(result as unknown as {meta?:{changes?:number}}).meta?.changes ?? 0},200,headers);
    }
    if (request.method === "GET" && url.pathname === "/api/expenses") {
      const accountId = url.searchParams.get("accountId");
      if (!accountId) return json({error:"accountId is required."},400,headers);
      const result = await env.DB.prepare("SELECT id,account_id AS accountId,date,category,description,amount FROM trading_expenses WHERE user_id=? AND account_id=? ORDER BY date DESC LIMIT 2000").bind(user.id,accountId).all();
      return json({expenses:result.results ?? []},200,headers);
    }
    if (request.method === "POST" && url.pathname === "/api/expenses") {
      const input = await body(request);
      const accountId = typeof input?.accountId === "string" ? input.accountId : "";
      const amount = input?.amount, category = typeof input?.category === "string" ? input.category.trim() : "";
      const date = typeof input?.date === "string" ? input.date : new Date().toISOString();
      if (!accountId || !category || category.length>60 || typeof amount!=="number" || !Number.isFinite(amount) || amount<=0 || !Number.isFinite(Date.parse(date))) return json({error:"Invalid expense fields."},400,headers);
      const id = randomId();
      const description = typeof input?.description === "string" ? input.description.slice(0,500) : "";
      const result = await env.DB.prepare("INSERT INTO trading_expenses (id,user_id,account_id,date,category,description,amount) SELECT ?,user_id,?,?,?, ?,? FROM trading_accounts WHERE id=? AND user_id=?").bind(id,accountId,new Date(date).toISOString(),category,description,amount,accountId,user.id).run();
      const changes = (result as unknown as {meta?:{changes?:number}}).meta?.changes ?? 0;
      if (!changes) return json({error:"Account not found."},404,headers);
      return json({id},201,headers);
    }
    if (request.method === "DELETE" && url.pathname.startsWith("/api/expenses/")) {
      const id = decodeURIComponent(url.pathname.slice("/api/expenses/".length));
      const result = await env.DB.prepare("DELETE FROM trading_expenses WHERE id=? AND user_id=?").bind(id,user.id).run();
      return json({deleted:(result as unknown as {meta?:{changes?:number}}).meta?.changes ?? 0},200,headers);
    }
    if (request.method === "GET" && url.pathname === "/api/risk") {
      const accountId = url.searchParams.get("accountId");
      if (!accountId) return json({error:"accountId is required."},400,headers);
      const risk = await env.DB.prepare("SELECT account_id AS accountId,risk_per_trade_percent AS riskPerTradePercent,daily_loss_limit_percent AS dailyLossLimitPercent,max_open_positions AS maxOpenPositions FROM risk_profiles WHERE account_id=? AND user_id=?").bind(accountId,user.id).first();
      return json({risk},200,headers);
    }
    if (request.method === "PUT" && url.pathname === "/api/risk") {
      const input = await body(request);
      const accountId = typeof input?.accountId === "string" ? input.accountId : "";
      const risk = input?.riskPerTradePercent, daily = input?.dailyLossLimitPercent, max = input?.maxOpenPositions ?? 3;
      if (!accountId || typeof risk!=="number" || !Number.isFinite(risk) || risk<=0 || risk>10 || typeof daily!=="number" || !Number.isFinite(daily) || daily<=0 || daily>100 || !Number.isInteger(max) || (max as number)<1 || (max as number)>100) return json({error:"Invalid risk profile."},400,headers);
      const result = await env.DB.prepare("INSERT INTO risk_profiles (user_id,account_id,risk_per_trade_percent,daily_loss_limit_percent,max_open_positions) SELECT ?,id,?,?,? FROM trading_accounts WHERE id=? AND user_id=? ON CONFLICT(account_id) DO UPDATE SET risk_per_trade_percent=excluded.risk_per_trade_percent,daily_loss_limit_percent=excluded.daily_loss_limit_percent,max_open_positions=excluded.max_open_positions,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(user.id,risk,daily,max,accountId,user.id).run();
      const changes = (result as unknown as {meta?:{changes?:number}}).meta?.changes ?? 0;
      if (!changes) return json({error:"Account not found."},404,headers);
      return json({ok:true},200,headers);
    }

    if (request.method === "DELETE" && url.pathname.startsWith("/api/accounts/")) {
      const id = decodeURIComponent(url.pathname.slice("/api/accounts/".length));
      const result = await env.DB.prepare("DELETE FROM trading_accounts WHERE id=? AND user_id=?").bind(id,user.id).run();
      return json({deleted:(result as unknown as {meta?:{changes?:number}}).meta?.changes ?? 0},200,headers);
    }
  }
  return json({error:"Not found"},404,headers);
}
export default { fetch: handle };
