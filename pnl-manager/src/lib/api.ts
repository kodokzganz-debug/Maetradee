const API_BASE = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");

export interface ApiUser { id: string; email: string }
export interface ApiAccount {
  id: string; name: string; broker: string; currency: string;
  initialBalance: number; createdAt?: string;
}
export interface ApiTrade {
  id: string; accountId: string; symbol: string; side: "BUY" | "SELL";
  status: "OPEN" | "CLOSED"; openedAt: string; closedAt?: string;
  entryPrice: number; exitPrice?: number; volume: number; grossPnl?: number;
  commission: number; swap: number; otherFees: number; riskAmount?: number;
  notes?: string; source: "MANUAL" | "IMPORT"; externalId?: string;
}
export interface ApiExpense {
  id: string; accountId: string; date: string; category: string;
  description: string; amount: number;
}
export interface ApiRisk {
  accountId: string; riskPerTradePercent: number;
  dailyLossLimitPercent: number; maxOpenPositions: number;
}
type ApiOptions = Omit<RequestInit, "body"> & { body?: unknown };

export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); this.name = "ApiError"; }
}
async function request<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body !== undefined) headers.set("content-type", "application/json");
  let response: Response;
  const token = sessionStorage.getItem("maetrade.session");
  if (token) headers.set("authorization", `Bearer ${token}`);
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options, headers, credentials: "omit",
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError("Cannot reach MAETRADE API. Check connection and API configuration.", 0);
  }
  const payload = await response.json().catch(() => ({})) as { error?: string } & T;
  if (!response.ok) throw new ApiError(payload.error || `Request failed (${response.status}).`, response.status);
  return payload;
}

export const api = {
  health: () => request<{ok:boolean;service:string}>("/api/health"),
  me: () => request<{user:ApiUser}>("/api/auth/me"),
  register: async (email:string,password:string) => { const r=await request<{user:ApiUser;token:string}>("/api/auth/register",{method:"POST",body:{email,password}}); sessionStorage.setItem("maetrade.session",r.token); return r; },
  login: async (email:string,password:string) => { const r=await request<{user:ApiUser;token:string}>("/api/auth/login",{method:"POST",body:{email,password}}); sessionStorage.setItem("maetrade.session",r.token); return r; },
  google: (credential:string) => request<{user:ApiUser}>("/api/auth/google",{method:"POST",body:{credential}}),
  logout: async () => { try { return await request<{ok:boolean}>("/api/auth/logout",{method:"POST"}); } finally { sessionStorage.removeItem("maetrade.session"); } },
  accounts: () => request<{accounts:ApiAccount[]}>("/api/accounts"),
  createAccount: (account:{name:string;broker?:string;currency:string;initialBalance:number}) => request<{account:ApiAccount}>("/api/accounts",{method:"POST",body:account}),
  deleteAccount: (id:string) => request<{deleted:number}>(`/api/accounts/${encodeURIComponent(id)}`,{method:"DELETE"}),
  trades: (accountId:string) => request<{trades:ApiTrade[]}>(`/api/trades?accountId=${encodeURIComponent(accountId)}`),
  createTrade: (trade:Omit<ApiTrade,"id"> & {id?:string}) => request<{id:string}>("/api/trades",{method:"POST",body:trade}),
  deleteTrade: (id:string) => request<{deleted:number}>(`/api/trades/${encodeURIComponent(id)}`,{method:"DELETE"}),
  expenses: (accountId:string) => request<{expenses:ApiExpense[]}>(`/api/expenses?accountId=${encodeURIComponent(accountId)}`),
  createExpense: (expense:Omit<ApiExpense,"id">) => request<{id:string}>("/api/expenses",{method:"POST",body:expense}),
  deleteExpense: (id:string) => request<{deleted:number}>(`/api/expenses/${encodeURIComponent(id)}`,{method:"DELETE"}),
  risk: (accountId:string) => request<{risk:ApiRisk|null}>(`/api/risk?accountId=${encodeURIComponent(accountId)}`),
  saveRisk: (risk:ApiRisk) => request<{ok:boolean}>("/api/risk",{method:"PUT",body:risk}),
};
