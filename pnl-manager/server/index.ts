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
const json = (data: unknown, status = 200, headers: HeadersInit = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });
const randomId = () => crypto.randomUUID();
const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, "0")).join("");
const digest = async (value: string) => hex(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
const cookieValue = (request: Request) => request.headers.get("cookie")?.split(";").map(v => v.trim()).find(v => v.startsWith("mt_session="))?.slice(11) ?? "";
const cookie = (value: string, maxAge: number) => `mt_session=${value}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAge}`;
const validEmail = (s: string) => s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
async function passwordHash(password: string, salt = crypto.getRandomValues(new Uint8Array(16))) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 210000 }, key, 256);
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
  const token = cookieValue(request);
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
  if (origin && allowed && origin === allowed) {
    headers.set("access-control-allow-origin", allowed);
    headers.set("access-control-allow-credentials", "true");
    headers.set("vary", "Origin");
  }
  headers.set("access-control-allow-methods", "GET,POST,OPTIONS");
  headers.set("access-control-allow-headers", "content-type");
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
    return json({ user: { id:userId,email } },201,{...Object.fromEntries(headers), "set-cookie":cookie(token,SESSION_SECONDS)});
  }
  if (request.method === "POST" && url.pathname === "/api/auth/login") {
    const input = await body(request);
    const email = typeof input?.email === "string" ? input.email.trim().toLowerCase() : "";
    const password = typeof input?.password === "string" ? input.password : "";
    const identity = await env.DB.prepare("SELECT u.id,u.email,i.password_hash FROM auth_identities i JOIN users u ON u.id=i.user_id WHERE i.provider='email' AND i.subject=?").bind(email).first<UserRow & {password_hash:string}>();
    if (!identity?.password_hash || !await verifyPassword(password,identity.password_hash)) return json({ error: "Invalid email or password." },401,headers);
    const token = await createSession(env.DB,identity.id);
    return json({ user:{id:identity.id,email:identity.email} },200,{...Object.fromEntries(headers),"set-cookie":cookie(token,SESSION_SECONDS)});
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
    const token = cookieValue(request);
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
  }
  return json({error:"Not found"},404,headers);
}
export default { fetch: handle };
