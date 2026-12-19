import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import {
  Activity, ArrowDownRight, ArrowUpRight, Bell, CalendarDays,
  ChevronDown, CircleHelp, FileUp, LayoutDashboard, LogOut, Menu,
  MoreHorizontal, Plus, Search, Settings2, ShieldCheck, Sparkles,
  TrendingUp, Wallet, X, Trash2, BookOpen, Receipt
} from "lucide-react";
import { calculatePerformance, calculateTradeFinancials, buildEquityCurve } from "./domain/metrics";
import type { Trade, TradingAccount, TradingExpense, RiskProfile } from "./domain/types";
import CsvImportPanel from "./components/CsvImportPanel";
import { api, ApiError } from "./lib/api";

const STORAGE_KEY = "maetrade.pnl.v2";
const makeId = () => globalThis.crypto?.randomUUID?.() ?? "mtd-" + Date.now() + "-" + Math.random().toString(36).slice(2);
const today = () => new Date().toISOString().slice(0, 16);
const money = (n: number, currency = "USD") => currency === "USC" ? n.toLocaleString("en-US", { maximumFractionDigits: 2 }) + " USC¢" : new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 2 }).format(n);
const initialAccount: TradingAccount = { id: "default", name: "Main account", broker: "Unspecified", currency: "USD", initialBalance: 0, createdAt: new Date().toISOString() };
type Store = { accounts: TradingAccount[]; trades: Trade[]; expenses: TradingExpense[]; risks: RiskProfile[] };
const emptyStore: Store = { accounts: [initialAccount], trades: [], expenses: [], risks: [] };

function loadStore(): Store {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyStore;
    const parsed = JSON.parse(raw) as Store;
    return {
      accounts: parsed.accounts?.length ? parsed.accounts : [initialAccount],
      trades: parsed.trades ?? [], expenses: parsed.expenses ?? [], risks: parsed.risks ?? []
    };
  } catch { return emptyStore; }
}

const navItems = [
  { id: "overview", label: "Overview", icon: LayoutDashboard, group: "WORKSPACE" },
  { id: "journal", label: "Trade journal", icon: BookOpen, group: "WORKSPACE" },
  { id: "risk", label: "Risk management", icon: ShieldCheck, group: "WORKSPACE" },
  { id: "accounts", label: "Accounts", icon: Wallet, group: "MANAGE" },
  { id: "expenses", label: "Expenses", icon: Receipt, group: "MANAGE" },
  { id: "import", label: "CSV import", icon: FileUp, group: "MANAGE" }
] as const;

function App() {
  const [store, setStore] = useState<Store>(loadStore);
  const [authUser, setAuthUser] = useState<{ id: string; email: string } | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [accountId, setAccountId] = useState(store.accounts[0]?.id ?? "default");
  const [tab, setTab] = useState("overview");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [showTradeDetails, setShowTradeDetails] = useState(false);
  const [sheetOffset, setSheetOffset] = useState(0);
  const dragStartY = useRef<number | null>(null);
  const [showAccount, setShowAccount] = useState(false);
  const [search, setSearch] = useState("");
  const [symbol, setSymbol] = useState("XAUUSD");
  const [side, setSide] = useState<"BUY" | "SELL">("BUY");
  const [openedAt, setOpenedAt] = useState(today());
  const [closedAt, setClosedAt] = useState(today());
  const [entryPrice, setEntryPrice] = useState("");
  const [exitPrice, setExitPrice] = useState("");
  const [volume, setVolume] = useState("0.01");
  const [grossPnl, setGrossPnl] = useState("");
  const [commission, setCommission] = useState("0");
  const [swap, setSwap] = useState("0");
  const [otherFees, setOtherFees] = useState("0");
  const [riskAmount, setRiskAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [expenseAmount, setExpenseAmount] = useState("");
  const [expenseCategory, setExpenseCategory] = useState("Data / tools");
  const [riskPct, setRiskPct] = useState("1");
  const [dailyLimit, setDailyLimit] = useState("3");

  useEffect(() => { localStorage.setItem(STORAGE_KEY, JSON.stringify(store)); }, [store]);
  useEffect(() => {
    api.me().then(r => setAuthUser(r.user)).catch(() => setAuthUser(null)).finally(() => setAuthReady(true));
  }, []);
  useEffect(() => {
    if (!authUser) return;
    let cancelled = false;
    (async () => {
      try {
        let remote = (await api.accounts()).accounts;
        if (!remote.length) {
          const made = await api.createAccount({ name: "Main account", broker: "Unspecified", currency: "USD", initialBalance: 0 });
          remote = [made.account];
        }
        if (cancelled) return;
        const accounts: TradingAccount[] = remote.map(a => ({
          id: a.id, name: a.name, broker: a.broker, currency: a.currency,
          initialBalance: a.initialBalance, createdAt: a.createdAt ?? new Date().toISOString()
        }));
        setStore(s => ({ ...s, accounts, trades: [], expenses: [], risks: [] }));
        setAccountId(accounts[0].id);
      } catch (e) {
        if (!cancelled) setAuthError(e instanceof Error ? e.message : "Cloud workspace unavailable.");
      }
    })();
    return () => { cancelled = true; };
  }, [authUser?.id]);
  useEffect(() => {
    if (!authUser || !accountId) return;
    let cancelled = false;
    (async () => {
      try {
        const [t, e, r] = await Promise.all([api.trades(accountId), api.expenses(accountId), api.risk(accountId)]);
        if (!cancelled) setStore(s => ({
          ...s,
          trades: [...s.trades.filter(x => x.accountId !== accountId), ...(t.trades as Trade[])],
          expenses: [...s.expenses.filter(x => x.accountId !== accountId), ...(e.expenses as TradingExpense[])],
          risks: [...s.risks.filter(x => x.accountId !== accountId), ...(r.risk ? [r.risk as RiskProfile] : [])]
        }));
      } catch (e) {
        if (!cancelled) setAuthError(e instanceof Error ? e.message : "Could not load cloud account data.");
      }
    })();
    return () => { cancelled = true; };
  }, [authUser?.id, accountId]);

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setAuthBusy(true); setAuthError("");
    try {
      const result = authMode === "login" ? await api.login(authEmail, authPassword) : await api.register(authEmail, authPassword);
      setAuthUser(result.user);
    } catch (e) {
      setAuthError(e instanceof ApiError ? e.message : "Authentication failed.");
    } finally { setAuthBusy(false); }
  }
  async function signOut() {
    try { await api.logout(); } finally { setAuthUser(null); setStore(emptyStore); setAccountId("default"); setAuthError(""); }
  }

  const account = store.accounts.find(a => a.id === accountId) ?? store.accounts[0];
  const trades = store.trades.filter(t => t.accountId === accountId);
  const expenses = store.expenses.filter(e => e.accountId === accountId);
  const stats = useMemo(() => calculatePerformance(trades, account?.initialBalance ?? 0), [trades, account]);
  const equity = useMemo(() => buildEquityCurve(trades, account?.initialBalance ?? 0), [trades, account]);
  const filteredTrades = trades.filter(t => (t.symbol + " " + t.side + " " + (t.notes ?? "")).toLowerCase().includes(search.toLowerCase()));
  const netAfterExpenses = stats.netPnl - expenses.reduce((s, e) => s + e.amount, 0);
  const activeRisk = store.risks.find(r => r.accountId === accountId);
  const equityPath = equity.length > 1
    ? equity.map((p, i) => (i === 0 ? "M" : "L") + " " + ((i / (equity.length - 1)) * 700) + " " + (160 - Math.max(0, Math.min(132, (p.equity - account.initialBalance + 100) / Math.max(1, Math.abs(stats.netPnl) + 200) * 132)))).join(" ")
    : "M0 125 L700 125";
  const pageTitles: Record<string, string> = {
    overview: "Trading overview", journal: "Trade journal", risk: "Risk management",
    accounts: "Trading accounts", expenses: "Trading expenses", import: "Import statement"
  };

  function resetForm() {
    setSymbol("XAUUSD"); setSide("BUY"); setOpenedAt(today()); setClosedAt(today());
    setEntryPrice(""); setExitPrice(""); setVolume("0.01"); setGrossPnl("");
    setCommission("0"); setSwap("0"); setOtherFees("0"); setRiskAmount(""); setNotes("");
  }
  async function saveTrade(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const entry = Number(entryPrice), vol = Number(volume), gross = Number(grossPnl);
    const comm = Number(commission), sw = Number(swap), fees = Number(otherFees);
    const exit = exitPrice.trim() ? Number(exitPrice) : undefined;
    const risk = riskAmount.trim() ? Number(riskAmount) : undefined;
    if ((exit !== undefined && grossPnl.trim() === "") || !symbol.trim() || !Number.isFinite(entry) || entry <= 0 || !Number.isFinite(vol) || vol <= 0 || !Number.isFinite(gross) || ![comm, sw, fees].every(Number.isFinite) || comm < 0 || fees < 0 || (exit !== undefined && (!Number.isFinite(exit) || exit <= 0)) || (risk !== undefined && (!Number.isFinite(risk) || risk <= 0))) return;
    const closed = exit !== undefined;
    const trade: Trade = {
      id: makeId(), accountId, symbol: symbol.trim().toUpperCase(), side,
      status: closed ? "CLOSED" : "OPEN", openedAt: new Date(openedAt).toISOString(),
      closedAt: closed ? new Date(closedAt).toISOString() : undefined,
      entryPrice: entry, exitPrice: exit, volume: vol, grossPnl: closed ? gross : undefined,
      commission: comm, swap: sw, otherFees: fees, riskAmount: risk,
      notes: notes.trim(), source: "MANUAL"
    };
    try {
      await api.createTrade(trade);
      setStore(s => ({ ...s, trades: [trade, ...s.trades] }));
      resetForm(); setShowAdd(false); setAuthError("");
    } catch (e) { setAuthError(e instanceof Error ? e.message : "Could not save trade."); }
  }
  async function addExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const amount = Number(expenseAmount);
    if (!Number.isFinite(amount) || amount <= 0) return;
    try {
      const expense = { id: makeId(), accountId, date: new Date().toISOString(), category: expenseCategory, description: "", amount };
      await api.createExpense(expense);
      setStore(s => ({ ...s, expenses: [expense, ...s.expenses] })); setExpenseAmount("");
    } catch (e) { setAuthError(e instanceof Error ? e.message : "Could not save expense."); }
  }
  async function saveRisk(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const riskPerTradePercent = Number(riskPct), dailyLossLimitPercent = Number(dailyLimit);
    if (!(riskPerTradePercent > 0 && riskPerTradePercent <= 10 && dailyLossLimitPercent > 0 && dailyLossLimitPercent <= 100)) return;
    const profile = { accountId, riskPerTradePercent, dailyLossLimitPercent, maxOpenPositions: 3 };
    try {
      await api.saveRisk(profile);
      setStore(s => ({ ...s, risks: [...s.risks.filter(r => r.accountId !== accountId), profile] }));
    } catch (e) { setAuthError(e instanceof Error ? e.message : "Could not save risk profile."); }
  }
  async function addAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const broker = String(form.get("broker") ?? "").trim();
    const currency = String(form.get("currency") ?? "USD");
    const balance = Number(form.get("balance"));
    if (!name || !Number.isFinite(balance) || balance < 0) return;
    try {
      const made = await api.createAccount({ name, broker, currency, initialBalance: balance });
      const next: TradingAccount = { ...made.account, createdAt: new Date().toISOString() };
      setStore(s => ({ ...s, accounts: [...s.accounts, next] }));
      setAccountId(next.id); setShowAccount(false);
    } catch (e) { setAuthError(e instanceof Error ? e.message : "Could not create account."); }
  }

  if (!authReady) return <div className="auth-screen"><div className="auth-card"><div className="brand-mark">M</div><h1>MAETRADE</h1><p>Connecting secure workspace...</p></div></div>;
  if (!authUser) return (
    <div className="auth-screen">
      <form className="auth-card" onSubmit={submitAuth}>
        <div className="brand-mark">M</div><span className="panel-kicker">PERSONAL TRADING OS</span>
        <h1>{authMode === "login" ? "Welcome back" : "Create your workspace"}</h1>
        <p>Secure cloud journal for your trading performance.</p>
        <label>Email<input type="email" autoComplete="email" value={authEmail} onChange={e => setAuthEmail(e.target.value)} required /></label>
        <label>Password<input type="password" minLength={12} autoComplete={authMode === "login" ? "current-password" : "new-password"} value={authPassword} onChange={e => setAuthPassword(e.target.value)} required /></label>
        {authError && <p className="auth-error">{authError}</p>}
        <button className="primary-btn auth-submit" disabled={authBusy}>{authBusy ? "Please wait..." : authMode === "login" ? "Sign in" : "Create account"}</button>
        <button type="button" className="text-btn" onClick={() => { setAuthMode(authMode === "login" ? "register" : "login"); setAuthError(""); }}>
          {authMode === "login" ? "Create a new account" : "I already have an account"}
        </button>
        <small>Password minimum 12 characters. Email sign-in is enabled.</small>
      </form>
    </div>
  );

  return (
    <div className="app-shell">
      {mobileNavOpen && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} />}
      <aside className={"sidebar " + (mobileNavOpen ? "sidebar-open" : "")}>
        <div className="brand">
          <div className="brand-mark">M</div>
          <div className="brand-copy"><strong>MAETRADE</strong><span>TRADING INTELLIGENCE</span></div>
          <button className="icon-btn mobile-close" onClick={() => setMobileNavOpen(false)} aria-label="Close menu"><X size={18} /></button>
        </div>
        <div className="workspace-switch"><div className="workspace-avatar">M</div><div><span>WORKSPACE</span><strong>{account?.name ?? "Main account"}</strong></div><ChevronDown size={15} /></div>
        <div className="nav-group-label">YOUR WORKSPACE</div>
        <nav className="side-nav">
          {navItems.map(item => (
            <button key={item.id} className={"nav-item " + (tab === item.id ? "active" : "")} onClick={() => { setTab(item.id); setMobileNavOpen(false); }}>
              <item.icon size={17} strokeWidth={1.8} /><span>{item.label}</span>{tab === item.id && <span className="nav-active-dot" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-spacer" />
        <div className="sidebar-mini-card"><div className="mini-card-icon"><Sparkles size={16} /></div><strong>Trade with intention.</strong><p>Your process is your edge. Keep every decision measurable.</p><button onClick={() => setTab("risk")}>Review risk limits <ArrowUpRight size={13} /></button></div>
        <button className="sidebar-utility" onClick={() => setTab("risk")}><Settings2 size={16} /> Preferences</button>
        <div className="profile-block">
          <div className="avatar">M</div><div className="profile-copy"><strong>{authUser.email.split("@")[0]}</strong><span>{authUser.email}</span></div>
          <button className="icon-btn" onClick={signOut} aria-label="Sign out"><LogOut size={16} /></button>
        </div>
      </aside>

      <div className="app-content">
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-btn mobile-menu" onClick={() => setMobileNavOpen(true)} aria-label="Open menu"><Menu size={20} /></button>
            <div className="breadcrumb">Workspace <span>/</span> <strong>{pageTitles[tab]}</strong></div>
          </div>
          <div className="topbar-actions">
            <div className="top-search"><Search size={16} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search trades..." /><kbd>⌘ K</kbd></div>
            <button className="icon-btn notification-btn" aria-label="Notifications"><Bell size={18} /></button>
            <button className="top-avatar" aria-label="Account profile">M</button>
          </div>
        </header>

        <div className="dashboard-layout">
          <main className="main-area">
            {authError && <div className="auth-error page-alert" role="alert">{authError}</div>}
            <section className="page-heading">
              <div>
                <div className="eyebrow"><span className="live-dot" /> YOUR PRIVATE TRADING WORKSPACE</div>
                <h1>{pageTitles[tab] ?? "Trading overview"}</h1>
                <p>One clear view of your performance, risk and trading decisions.</p>
              </div>
              <div className="heading-actions">
                <select className="account-select" value={accountId} onChange={e => setAccountId(e.target.value)} aria-label="Select trading account">
                  {store.accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
                <button className="primary-btn" onClick={() => setShowAdd(true)}><Plus size={16} /> New trade</button>
              </div>
            </section>

            {tab === "overview" && <>
              <section className="metrics-grid">
                <Metric label="NET PROFIT & LOSS" value={money(stats.netPnl, account.currency)} helper="After trading fees" positive={stats.netPnl >= 0} icon={<Wallet size={17} />} />
                <Metric label="WIN RATE" value={stats.winRate.toFixed(1) + "%"} helper={stats.wins + " wins / " + stats.closedTrades + " closed"} positive icon={<TargetIcon />} />
                <Metric label="PROFIT FACTOR" value={stats.profitFactor === null ? "∞" : stats.profitFactor.toFixed(2)} helper="Net wins / net losses" positive={stats.profitFactor === null || stats.profitFactor >= 1} icon={<Activity size={17} />} />
                <Metric label="CLOSED TRADES" value={String(stats.closedTrades).padStart(2, "0")} helper={trades.filter(t => t.status === "OPEN").length + " open positions"} positive icon={<CalendarDays size={17} />} />
              </section>

              <section className="dashboard-main-grid">
                <div className="panel equity-panel">
                  <div className="panel-heading">
                    <div><span className="panel-kicker">PERFORMANCE ANALYTICS</span><h2>Equity curve</h2></div>
                    <button className="subtle-icon-btn" aria-label="More chart options"><MoreHorizontal size={19} /></button>
                  </div>
                  <div className="equity-summary"><div><span>Current account equity</span><strong>{money(account.initialBalance + stats.netPnl, account.currency)}</strong></div><span className={"trend-pill " + (stats.netPnl >= 0 ? "up" : "down")}>{stats.netPnl >= 0 ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}{money(Math.abs(stats.netPnl), account.currency)} net</span></div>
                  <div className="chart-wrap">
                    <div className="chart-y-labels"><span>{money(account.initialBalance + Math.max(100, Math.abs(stats.netPnl)), account.currency)}</span><span>{money(account.initialBalance, account.currency)}</span><span>{money(account.initialBalance - Math.max(100, Math.abs(stats.netPnl)), account.currency)}</span></div>
                    <svg viewBox="0 0 700 170" preserveAspectRatio="none" role="img" aria-label="Equity curve based on closed trade performance">
                      <defs><linearGradient id="equityFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#a78bfa" stopOpacity=".28" /><stop offset="100%" stopColor="#a78bfa" stopOpacity="0" /></linearGradient></defs>
                      <path d={equityPath + " L700 170 L0 170 Z"} fill="url(#equityFill)" />
                      <path d={equityPath} fill="none" stroke="#b49aff" strokeWidth="2.8" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </div>
                  <div className="chart-foot"><span><i className="legend-dot" /> Cumulative net P&L</span><span>{equity.length} closed trades plotted</span></div>
                </div>

                <div className="panel performance-panel">
                  <div className="panel-heading"><div><span className="panel-kicker">ACCOUNT HEALTH</span><h2>Performance snapshot</h2></div><Activity size={17} className="muted-icon" /></div>
                  <div className="snapshot-score"><div className="snapshot-ring"><span>{stats.closedTrades ? stats.winRate.toFixed(0) : "—"}<small>%</small></span></div><div><strong>Win rate</strong><p>{stats.closedTrades ? "Based on closed trades" : "Waiting for your first trade"}</p></div></div>
                  <div className="snapshot-row"><span>Winning trades</span><strong className="positive-text">{stats.wins}</strong></div>
                  <div className="snapshot-row"><span>Losing trades</span><strong className="negative-text">{stats.losses}</strong></div>
                  <div className="snapshot-row"><span>Max drawdown</span><strong>{money(stats.maxDrawdown, account.currency)}</strong></div>
                  <div className="snapshot-row"><span>Net after expenses</span><strong className={netAfterExpenses >= 0 ? "positive-text" : "negative-text"}>{money(netAfterExpenses, account.currency)}</strong></div>
                </div>
              </section>

              <TradeTable trades={filteredTrades.slice(0, 5)} currency={account.currency} search={search} setSearch={setSearch} onViewAll={() => setTab("journal")} />
            </>}

            {tab === "journal" && <TradeTable trades={filteredTrades} currency={account.currency} search={search} setSearch={setSearch} onDelete={id => { api.deleteTrade(id).then(() => setStore(s => ({ ...s, trades: s.trades.filter(t => t.id !== id) }))).catch(e => setAuthError(e instanceof Error ? e.message : "Could not delete trade.")); }} />}
            {tab === "risk" && <section className="panel form-panel"><div className="panel-heading"><div><span className="panel-kicker">CAPITAL PROTECTION</span><h2>Risk profile</h2></div><ShieldCheck size={19} className="muted-icon" /></div><p>These are planning limits, not automatic broker-side protections.</p><form onSubmit={saveRisk} className="settings-form"><label>Risk per trade (%)<input type="number" min="0.1" max="10" step="0.1" value={riskPct} onChange={e => setRiskPct(e.target.value)} /></label><label>Daily loss limit (%)<input type="number" min="0.1" max="100" step="0.1" value={dailyLimit} onChange={e => setDailyLimit(e.target.value)} /></label><button className="primary-btn" type="submit">Save risk profile</button></form>{activeRisk && <p className="modal-note">Saved: {activeRisk.riskPerTradePercent}% per trade, {activeRisk.dailyLossLimitPercent}% daily limit.</p>}</section>}
            {tab === "accounts" && <section className="panel form-panel"><div className="panel-heading"><div><span className="panel-kicker">PORTFOLIO</span><h2>Your trading accounts</h2></div><button className="primary-btn" onClick={() => setShowAccount(true)}><Plus size={16} /> Add account</button></div>{store.accounts.map(a => <div className="account-row" key={a.id}><div><strong>{a.name}</strong><p>{a.broker} · {a.currency}</p></div><strong>{money(a.initialBalance, a.currency)}</strong><button className="text-btn" onClick={() => setAccountId(a.id)}>Select account</button></div>)}</section>}
            {tab === "import" && <CsvImportPanel accountId={accountId} trades={trades} currency={account.currency} onImport={newTrades => { (async () => { try { for (const t of newTrades) await api.createTrade(t); setStore(s => ({ ...s, trades: [...newTrades, ...s.trades] })); } catch (e) { setAuthError(e instanceof Error ? e.message : "CSV import failed."); } })(); }} />}
            {tab === "expenses" && <section className="panel form-panel"><div className="panel-heading"><div><span className="panel-kicker">OPERATING COSTS</span><h2>Trading expenses</h2></div><Receipt size={18} className="muted-icon" /></div><p>Record subscriptions, data, VPS, education, and other operating costs.</p><form onSubmit={addExpense} className="settings-form"><label>Category<select value={expenseCategory} onChange={e => setExpenseCategory(e.target.value)}><option>Data / tools</option><option>VPS / hosting</option><option>Education</option><option>Other</option></select></label><label>Amount ({account.currency})<input type="number" min="0.01" step="0.01" value={expenseAmount} onChange={e => setExpenseAmount(e.target.value)} required /></label><button className="primary-btn" type="submit">Add expense</button></form><div className="account-row"><strong>Total expenses</strong><strong>{money(expenses.reduce((s, e) => s + e.amount, 0), account.currency)}</strong></div>{expenses.map(e => <div className="account-row" key={e.id}><div><strong>{e.category}</strong><p>{new Date(e.date).toLocaleDateString()}</p></div><strong>{money(e.amount, account.currency)}</strong><button className="icon-btn" onClick={() => { api.deleteExpense(e.id).then(() => setStore(s => ({ ...s, expenses: s.expenses.filter(x => x.id !== e.id) }))).catch(err => setAuthError(err instanceof Error ? err.message : "Could not delete expense.")); }} aria-label="Delete expense"><Trash2 size={16} /></button></div>)}</section>}
            <footer className="page-footer"><span>MAETRADE · PRIVATE TRADING INTELLIGENCE</span><span><span className="footer-live-dot" /> Cloud workspace connected</span></footer>
          </main>

          <aside className="right-rail">
            <div className="rail-welcome"><div><span className="panel-kicker">YOUR WORKSPACE</span><h2>Stay in control.</h2><p>Measure the process. Improve the next decision.</p></div><div className="welcome-orb"><Sparkles size={23} /></div></div>
            <div className="rail-panel"><div className="rail-heading"><strong>Account overview</strong><button className="subtle-icon-btn" aria-label="Account settings" onClick={() => setTab("accounts")}><MoreHorizontal size={17} /></button></div><div className="account-identity"><div className="rail-account-icon"><Wallet size={18} /></div><div><strong>{account?.name ?? "Main account"}</strong><span>{account?.broker ?? "Broker not set"}</span></div></div><div className="rail-balance-label">CURRENT EQUITY</div><div className="rail-balance">{money((account?.initialBalance ?? 0) + stats.netPnl, account?.currency)}</div><div className="rail-divider" /><div className="rail-stat"><span>Net P&L</span><strong className={stats.netPnl >= 0 ? "positive-text" : "negative-text"}>{money(stats.netPnl, account.currency)}</strong></div><div className="rail-stat"><span>Initial balance</span><strong>{money(account.initialBalance, account.currency)}</strong></div><button className="rail-link" onClick={() => setTab("accounts")}>Manage accounts <ArrowUpRight size={13} /></button></div>
            <div className="rail-panel"><div className="rail-heading"><strong>Risk settings</strong><ShieldCheck size={16} className="muted-icon" /></div><div className="risk-status"><div className="risk-status-icon"><ShieldCheck size={18} /></div><div><strong>{activeRisk ? "Risk profile active" : "No risk profile yet"}</strong><span>{activeRisk ? "Your trading limits are configured." : "Set limits before your next trade."}</span></div></div><div className="rail-stat"><span>Risk per trade</span><strong>{activeRisk ? activeRisk.riskPerTradePercent + "%" : "Not set"}</strong></div><div className="rail-stat"><span>Daily loss limit</span><strong>{activeRisk ? activeRisk.dailyLossLimitPercent + "%" : "Not set"}</strong></div><button className="rail-link" onClick={() => setTab("risk")}>Configure risk <ArrowUpRight size={13} /></button></div>
            <div className="rail-panel rail-activity"><div className="rail-heading"><strong>Workspace activity</strong><span className="activity-live"><i /> LIVE</span></div><div className="activity-stat"><span>Trade records</span><strong>{trades.length}</strong></div><div className="activity-stat"><span>Expenses logged</span><strong>{expenses.length}</strong></div><div className="activity-stat"><span>Account currency</span><strong>{account.currency}</strong></div><div className="activity-sparkline"><svg viewBox="0 0 240 48" preserveAspectRatio="none"><path d="M0 36 C16 33 20 15 38 20 S63 39 80 26 S105 9 120 21 S145 32 162 15 S187 23 201 12 S225 17 240 4" fill="none" stroke="#a78bfa" strokeWidth="2" strokeLinecap="round" /><path d="M0 36 C16 33 20 15 38 20 S63 39 80 26 S105 9 120 21 S145 32 162 15 S187 23 201 12 S225 17 240 4 L240 48 L0 48 Z" fill="url(#railFill)" /><defs><linearGradient id="railFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#a78bfa" stopOpacity=".22" /><stop offset="1" stopColor="#a78bfa" stopOpacity="0" /></linearGradient></defs></svg></div></div>
            <button className="help-card" onClick={() => setTab("risk")}><span><CircleHelp size={18} /></span><div><strong>Need a clearer process?</strong><small>Review your risk management settings.</small></div><ArrowUpRight size={14} /></button>
          </aside>
        </div>
      </div>

      {showAdd && <div className="modal-backdrop trade-sheet-backdrop" onClick={e => { if (e.target === e.currentTarget) setShowAdd(false); }}>
        <form className="trade-modal trade-sheet" onSubmit={saveTrade} style={{ transform: `translateY(${sheetOffset}px)` }}>
          <div className="sheet-drag-zone" onPointerDown={e => { dragStartY.current = e.clientY; e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={e => { if (dragStartY.current !== null) setSheetOffset(Math.max(0, e.clientY - dragStartY.current)); }} onPointerUp={() => { if (sheetOffset > 110) setShowAdd(false); setSheetOffset(0); dragStartY.current = null; }} onPointerCancel={() => { setSheetOffset(0); dragStartY.current = null; }}>
            <span className="sheet-grabber" />
          </div>
          <div className="modal-head"><div><span className="panel-kicker">QUICK JOURNAL</span><h2>Add a trade</h2><p className="sheet-subtitle">Record the essentials. Add details only when needed.</p></div><button type="button" className="icon-btn" onClick={() => setShowAdd(false)} aria-label="Close add trade"><X size={18} /></button></div>
          <div className="trade-quick-grid">
            <label>Symbol<input value={symbol} onChange={e => setSymbol(e.target.value)} placeholder="XAUUSD" required /></label>
            <div className="trade-side-field"><span>Direction</span><div className="trade-side-toggle"><button type="button" className={side === "BUY" ? "selected buy" : ""} onClick={() => setSide("BUY")}>Buy</button><button type="button" className={side === "SELL" ? "selected sell" : ""} onClick={() => setSide("SELL")}>Sell</button></div></div>
            <label>Entry price<input type="number" min="0.0000001" step="any" inputMode="decimal" value={entryPrice} onChange={e => setEntryPrice(e.target.value)} placeholder="0.00" required /></label>
            <label>Lot size<input type="number" min="0.0000001" step="any" inputMode="decimal" value={volume} onChange={e => setVolume(e.target.value)} required /></label>
            <label>Exit price <span className="optional-label">Optional, leave blank if open</span><input type="number" min="0.0000001" step="any" inputMode="decimal" value={exitPrice} onChange={e => setExitPrice(e.target.value)} placeholder="Still open?" /></label>
            {exitPrice.trim() && <label>Gross P&L ({account.currency})<input type="number" step="0.01" inputMode="decimal" value={grossPnl} onChange={e => setGrossPnl(e.target.value)} placeholder="Broker result" required /></label>}
          </div>
          <button type="button" className="details-toggle" onClick={() => setShowTradeDetails(v => !v)}><span>{showTradeDetails ? "Hide extra details" : "Add details (dates, fees, risk, notes)"}</span><ChevronDown size={16} className={showTradeDetails ? "rotated" : ""} /></button>
          {showTradeDetails && <div className="trade-extra-grid">
            <label>Open date<input type="datetime-local" value={openedAt} onChange={e => setOpenedAt(e.target.value)} required /></label>
            {exitPrice.trim() && <label>Close date<input type="datetime-local" value={closedAt} onChange={e => setClosedAt(e.target.value)} /></label>}
            <label>Commission<input type="number" min="0" step="0.01" inputMode="decimal" value={commission} onChange={e => setCommission(e.target.value)} /></label>
            <label>Swap (+ credit / - charge)<input type="number" step="0.01" inputMode="decimal" value={swap} onChange={e => setSwap(e.target.value)} /></label>
            <label>Other fees<input type="number" min="0" step="0.01" inputMode="decimal" value={otherFees} onChange={e => setOtherFees(e.target.value)} /></label>
            <label>Initial risk amount<input type="number" min="0.01" step="0.01" inputMode="decimal" value={riskAmount} onChange={e => setRiskAmount(e.target.value)} placeholder="Optional" /></label>
            <label className="notes-field">Notes<textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder="Setup, execution, lesson learned..." /></label>
          </div>}
          <p className="modal-note">Net P&L is calculated after commission, swap and other fees.</p>
          <button className="primary-btn modal-submit" type="submit"><Plus size={16} /> Save trade</button>
        </form>
      </div>}
      {showAccount && <div className="modal-backdrop"><form className="trade-modal" onSubmit={addAccount}><div className="modal-head"><h2>New trading account</h2><button type="button" className="icon-btn" onClick={() => setShowAccount(false)}><X size={18} /></button></div><label>Account name<input name="name" required placeholder="Exness Cent" /></label><label>Broker<input name="broker" placeholder="Broker name" /></label><label>Currency<select name="currency"><option>USD</option><option>USC</option><option>IDR</option><option>EUR</option></select></label><label>Initial balance<input name="balance" type="number" min="0" step="0.01" defaultValue="0" required /></label><button className="primary-btn modal-submit" type="submit">Create account</button></form></div>}
    </div>
  );
}

function TargetIcon() { return <TrendingUp size={17} />; }
function Metric({ label, value, helper, positive, icon }: { label: string; value: string; helper: string; positive: boolean; icon: ReactNode }) {
  return <div className="metric-card"><div className="metric-top"><span>{label}</span><div className="metric-icon">{icon}</div></div><div className="metric-value">{value}</div><div className={"metric-change " + (positive ? "is-positive" : "is-negative")}>{positive ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}{helper}</div></div>;
}
function TradeTable({ trades, currency, search, setSearch, onDelete, onViewAll }: { trades: Trade[]; currency: string; search: string; setSearch: (v: string) => void; onDelete?: (id: string) => void; onViewAll?: () => void }) {
  return <section className="panel trades-panel"><div className="panel-heading"><div><span className="panel-kicker">RECENT ACTIVITY</span><h2>Trade journal</h2></div><div className="trade-heading-actions">{onViewAll && <button className="text-btn" onClick={onViewAll}>View all <ArrowUpRight size={13} /></button>}<div className="table-search"><Search size={14} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Filter trades" /></div></div></div><div className="table-scroll"><table><thead><tr><th>INSTRUMENT</th><th>DIRECTION</th><th>STATUS</th><th>OPENED</th><th>NET RESULT</th><th /></tr></thead><tbody>{trades.map(t => { const net = t.status === "CLOSED" ? calculateTradeFinancials(t).netPnl : null; return <tr key={t.id}><td><div className="instrument"><span className="instrument-icon">{t.symbol.slice(0, 1)}</span><strong>{t.symbol}</strong></div></td><td><span className={"side-pill " + t.side.toLowerCase()}>{t.side}</span></td><td><span className="status-pill">{t.status === "CLOSED" ? "Closed" : "Open"}</span></td><td className="muted-cell">{new Date(t.openedAt).toLocaleDateString()}</td><td className={net === null ? "muted-cell" : net >= 0 ? "positive-text" : "negative-text"}>{net === null ? "Open" : money(net, currency)}</td><td>{onDelete && <button className="icon-btn table-delete" onClick={() => onDelete(t.id)} aria-label="Delete trade"><Trash2 size={14} /></button>}</td></tr>; })}{trades.length === 0 && <tr><td colSpan={6} className="empty-row"><div className="empty-icon"><BookOpen size={20} /></div><strong>No trades recorded yet</strong><span>Add your first trade to start tracking performance.</span></td></tr>}</tbody></table></div><div className="table-footer"><span>{trades.length} trade records</span><span>Results after fees</span></div></section>;
}
export default App;
