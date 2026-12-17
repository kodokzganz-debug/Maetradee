import { useEffect, useMemo, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Activity, ArrowDownRight, ArrowUpRight, CalendarDays, FileUp, LayoutDashboard, Plus, Search, ShieldCheck, Wallet, X, Trash2 } from "lucide-react";
import { calculatePerformance, calculateTradeFinancials, buildEquityCurve } from "./domain/metrics";
import type { Trade, TradingAccount, TradingExpense, RiskProfile } from "./domain/types";
import CsvImportPanel from "./components/CsvImportPanel";
import { api, ApiError } from "./lib/api";

const STORAGE_KEY = "maetrade.pnl.v2";
const makeId = () => globalThis.crypto?.randomUUID?.() ?? `mtd-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const today = () => new Date().toISOString().slice(0, 16);
const money = (n: number, currency = "USD") => currency === "USC" ? `${n.toLocaleString("en-US", { maximumFractionDigits: 2 })} USC¢` : new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 2 }).format(n);
const initialAccount: TradingAccount = { id: "default", name: "Main account", broker: "Unspecified", currency: "USD", initialBalance: 0, createdAt: new Date().toISOString() };

type Store = { accounts: TradingAccount[]; trades: Trade[]; expenses: TradingExpense[]; risks: RiskProfile[] };
const emptyStore: Store = { accounts: [initialAccount], trades: [], expenses: [], risks: [] };
function loadStore(): Store {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyStore;
    const parsed = JSON.parse(raw) as Store;
    return { accounts: parsed.accounts?.length ? parsed.accounts : [initialAccount], trades: parsed.trades ?? [], expenses: parsed.expenses ?? [], risks: parsed.risks ?? [] };
  } catch { return emptyStore; }
}

function App() {
  const [store, setStore] = useState<Store>(loadStore);
  const [authUser,setAuthUser]=useState<{id:string;email:string}|null>(null);
  const [authReady,setAuthReady]=useState(false);
  const [authBusy,setAuthBusy]=useState(false);
  const [authMode,setAuthMode]=useState<"login"|"register">("login");
  const [authEmail,setAuthEmail]=useState("");
  const [authPassword,setAuthPassword]=useState("");
  const [authError,setAuthError]=useState("");
  const [accountId, setAccountId] = useState(store.accounts[0]?.id ?? "default");
  const [tab, setTab] = useState("overview");
  const [showAdd, setShowAdd] = useState(false);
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
  useEffect(()=>{api.me().then(r=>setAuthUser(r.user)).catch(()=>setAuthUser(null)).finally(()=>setAuthReady(true));},[]);
  useEffect(()=>{if(!authUser)return;let cancelled=false;(async()=>{try{let remote=(await api.accounts()).accounts;if(!remote.length){const made=await api.createAccount({name:"Main account",broker:"Unspecified",currency:"USD",initialBalance:0});remote=[made.account];}if(cancelled)return;const accounts:TradingAccount[]=remote.map(a=>({id:a.id,name:a.name,broker:a.broker,currency:a.currency,initialBalance:a.initialBalance,createdAt:a.createdAt??new Date().toISOString()}));setStore(s=>({...s,accounts,trades:[],expenses:[],risks:[]}));setAccountId(accounts[0].id);}catch(e){if(!cancelled)setAuthError(e instanceof Error?e.message:"Cloud workspace unavailable.");}})();return()=>{cancelled=true;};},[authUser?.id]);
  useEffect(()=>{if(!authUser||!accountId)return;let cancelled=false;(async()=>{try{const [t,e,r]=await Promise.all([api.trades(accountId),api.expenses(accountId),api.risk(accountId)]);if(!cancelled)setStore(s=>({...s,trades:[...s.trades.filter(x=>x.accountId!==accountId),...(t.trades as Trade[])],expenses:[...s.expenses.filter(x=>x.accountId!==accountId),...(e.expenses as TradingExpense[])],risks:[...s.risks.filter(x=>x.accountId!==accountId),...(r.risk?[r.risk as RiskProfile]:[])]}));}catch(e){if(!cancelled)setAuthError(e instanceof Error?e.message:"Could not load cloud account data.");}})();return()=>{cancelled=true;};},[authUser?.id,accountId]);
  async function submitAuth(event:FormEvent<HTMLFormElement>){event.preventDefault();setAuthBusy(true);setAuthError("");try{const result=authMode==="login"?await api.login(authEmail,authPassword):await api.register(authEmail,authPassword);setAuthUser(result.user);}catch(e){setAuthError(e instanceof ApiError?e.message:"Authentication failed.");}finally{setAuthBusy(false);}}
  async function signOut(){try{await api.logout();}finally{setAuthUser(null);setStore(emptyStore);setAccountId("default");setAuthError("");}}
  const account = store.accounts.find(a => a.id === accountId) ?? store.accounts[0];
  const trades = store.trades.filter(t => t.accountId === accountId);
  const expenses = store.expenses.filter(e => e.accountId === accountId);
  const stats = useMemo(() => calculatePerformance(trades, account?.initialBalance ?? 0), [trades, account]);
  const equity = useMemo(() => buildEquityCurve(trades, account?.initialBalance ?? 0), [trades, account]);
  const filteredTrades = trades.filter(t => `${t.symbol} ${t.side} ${t.notes ?? ""}`.toLowerCase().includes(search.toLowerCase()));
  const netAfterExpenses = stats.netPnl - expenses.reduce((s, e) => s + e.amount, 0);
  const activeRisk = store.risks.find(r => r.accountId === accountId);

  function resetForm() {
    setSymbol("XAUUSD"); setSide("BUY"); setOpenedAt(today()); setClosedAt(today()); setEntryPrice(""); setExitPrice(""); setVolume("0.01"); setGrossPnl(""); setCommission("0"); setSwap("0"); setOtherFees("0"); setRiskAmount(""); setNotes("");
  }
  async function saveTrade(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const entry = Number(entryPrice), vol = Number(volume), gross = Number(grossPnl);
    const comm = Number(commission), sw = Number(swap), fees = Number(otherFees);
    const exit = exitPrice.trim() ? Number(exitPrice) : undefined;
    const risk = riskAmount.trim() ? Number(riskAmount) : undefined;
    if ((exit !== undefined && grossPnl.trim() === "") || !symbol.trim() || !Number.isFinite(entry) || entry <= 0 || !Number.isFinite(vol) || vol <= 0 || !Number.isFinite(gross) || ![comm, sw, fees].every(Number.isFinite) || comm < 0 || fees < 0 || (exit !== undefined && (!Number.isFinite(exit) || exit <= 0)) || (risk !== undefined && (!Number.isFinite(risk) || risk <= 0))) return;
    const closed = exit !== undefined;
    const trade: Trade = { id: makeId(), accountId, symbol: symbol.trim().toUpperCase(), side, status: closed ? "CLOSED" : "OPEN", openedAt: new Date(openedAt).toISOString(), closedAt: closed ? new Date(closedAt).toISOString() : undefined, entryPrice: entry, exitPrice: exit, volume: vol, grossPnl: closed ? gross : undefined, commission: comm, swap: sw, otherFees: fees, riskAmount: risk, notes: notes.trim(), source: "MANUAL" };
    try { await api.createTrade(trade); setStore(s => ({ ...s, trades: [trade, ...s.trades] })); resetForm(); setShowAdd(false); setAuthError(""); } catch(e) { setAuthError(e instanceof Error?e.message:"Could not save trade."); }
  }
  async function addExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const amount = Number(expenseAmount); if (!Number.isFinite(amount) || amount <= 0) return;
    try { const expense={id:makeId(),accountId,date:new Date().toISOString(),category:expenseCategory,description:"",amount}; await api.createExpense(expense); setStore(s=>({...s,expenses:[expense,...s.expenses]})); setExpenseAmount(""); } catch(e) { setAuthError(e instanceof Error?e.message:"Could not save expense."); }
  }
  async function saveRisk(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const riskPerTradePercent = Number(riskPct), dailyLossLimitPercent = Number(dailyLimit);
    if (!(riskPerTradePercent > 0 && riskPerTradePercent <= 10 && dailyLossLimitPercent > 0 && dailyLossLimitPercent <= 100)) return;
    const profile={accountId,riskPerTradePercent,dailyLossLimitPercent,maxOpenPositions:3}; try { await api.saveRisk(profile); setStore(s=>({...s,risks:[...s.risks.filter(r=>r.accountId!==accountId),profile]})); } catch(e) { setAuthError(e instanceof Error?e.message:"Could not save risk profile."); }
  }
  async function addAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); const name = String(form.get("name") ?? "").trim(); const broker = String(form.get("broker") ?? "").trim(); const currency = String(form.get("currency") ?? "USD"); const balance = Number(form.get("balance"));
    if (!name || !Number.isFinite(balance) || balance < 0) return;
    try { const made=await api.createAccount({name,broker,currency,initialBalance:balance}); const next:TradingAccount={...made.account,createdAt:new Date().toISOString()}; setStore(s=>({...s,accounts:[...s.accounts,next]}));setAccountId(next.id);setShowAccount(false); } catch(e) { setAuthError(e instanceof Error?e.message:"Could not create account."); }
  }

  if(!authReady)return <div className="auth-screen"><div className="auth-card"><div className="brand-mark">M</div><h1>MAETRADE</h1><p>Connecting secure workspace...</p></div></div>;
  if(!authUser)return <div className="auth-screen"><form className="auth-card" onSubmit={submitAuth}><div className="brand-mark">M</div><span className="panel-kicker">PERSONAL TRADING OS</span><h1>{authMode==="login"?"Welcome back":"Create your workspace"}</h1><p>Secure cloud journal for your trading performance.</p><label>Email<input type="email" autoComplete="email" value={authEmail} onChange={e=>setAuthEmail(e.target.value)} required/></label><label>Password<input type="password" minLength={12} autoComplete={authMode==="login"?"current-password":"new-password"} value={authPassword} onChange={e=>setAuthPassword(e.target.value)} required/></label>{authError&&<p className="auth-error">{authError}</p>}<button className="primary-btn" disabled={authBusy}>{authBusy?"Please wait...":authMode==="login"?"Sign in":"Create account"}</button><button type="button" className="text-btn" onClick={()=>{setAuthMode(authMode==="login"?"register":"login");setAuthError("");}}>{authMode==="login"?"Create a new account":"I already have an account"}</button><small>Password minimum 12 characters. Email sign-in is enabled.</small></form></div>;
  return <div className="app-shell">
    <aside className="sidebar"><div className="brand"><div className="brand-mark">M</div><div><strong>MAETRADE</strong><span>P&L MANAGER</span></div></div><div className="workspace-label">WORKSPACE</div><nav>
      {([["overview","Overview",LayoutDashboard],["journal","Trade journal",Activity],["risk","Risk manager",ShieldCheck],["accounts","Accounts",Wallet],["expenses","Expenses",FileUp],["import","CSV import",FileUp]] as const).map(([id,label,Icon]) => <button key={id} className={`nav-item ${tab===id?"active":""}`} onClick={()=>setTab(id)}><Icon size={18}/>{label}</button>)}
    </nav><div className="sidebar-bottom"><div className="upgrade-card"><strong>Trade with intention.</strong><p>Your journal is connected to your private cloud workspace.</p></div><div className="profile"><div className="avatar">M</div><div><strong>{account?.name ?? "Workspace"}</strong><span>{authUser.email}</span></div></div></div></aside>
    <main className="main-area">{authError&&<div className="auth-error" role="alert">{authError}</div>}<header className="topbar"><span className="breadcrumb">Workspace <span>/</span> {tab}</span><div className="top-actions"><select className="account-select" value={accountId} onChange={e=>setAccountId(e.target.value)}>{store.accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select><button className="icon-btn" onClick={()=>setShowAccount(true)} aria-label="Add account"><Plus size={18}/></button><button className="text-btn" onClick={signOut}>Sign out</button></div></header>
      <section className="page-heading"><div><div className="eyebrow"><span className="live-dot"/> PERSONAL TRADING OS</div><h1>{tab==="overview"?"Performance overview":tab==="journal"?"Trade journal":tab==="risk"?"Risk manager":tab==="accounts"?"Trading accounts":tab==="import"?"Import broker statement":"Trading expenses"}</h1><p>Track realized performance, fees, and trading discipline.</p></div><div className="heading-actions"><button className="primary-btn" onClick={()=>setShowAdd(true)}><Plus size={17}/> Add trade</button></div></section>
      {tab==="overview" && <>
        <section className="metrics-grid">
          <Metric label="NET P&L" value={money(stats.netPnl,account.currency)} change="After commission, swap & fees" positive={stats.netPnl>=0} icon={<Wallet size={17}/>} />
          <Metric label="WIN RATE" value={`${stats.winRate.toFixed(1)}%`} change={`${stats.wins} wins / ${stats.closedTrades} closed`} positive icon={<Activity size={17}/>} />
          <Metric label="PROFIT FACTOR" value={stats.profitFactor===null?"∞":stats.profitFactor.toFixed(2)} change="Net wins / net losses" positive={stats.profitFactor===null||stats.profitFactor>=1} icon={<ShieldCheck size={17}/>} />
          <Metric label="CLOSED TRADES" value={String(stats.closedTrades).padStart(2,"0")} change={`${trades.filter(t=>t.status==="OPEN").length} open positions`} positive icon={<CalendarDays size={17}/>} />
        </section>
        <section className="content-grid"><div className="panel equity-panel"><div className="panel-heading"><div><span className="panel-kicker">PERFORMANCE</span><h2>Equity overview</h2></div></div><div className="equity-value">{money(account.initialBalance+stats.netPnl,account.currency)} <span className="positive-chip">Current equity</span></div><div className="chart-wrap"><svg viewBox="0 0 680 190" preserveAspectRatio="none" role="img" aria-label="Equity curve"><path d={equity.length>1?equity.map((p,i)=>`${i===0?"M":"L"} ${(i/(equity.length-1))*680} ${180-Math.max(0,Math.min(160,(p.equity-account.initialBalance+100)/Math.max(1,Math.abs(stats.netPnl)+200)*160))}`).join(" "):"M0 150 L680 150"} fill="none" stroke="#a78bfa" strokeWidth="3" vectorEffect="non-scaling-stroke"/></svg></div><div className="chart-foot"><span><i className="legend-dot"/> Cumulative net P&L</span><span>{equity.length} closed trades plotted</span></div></div>
        <div className="panel breakdown-panel"><div className="panel-heading"><div><span className="panel-kicker">DISCIPLINE</span><h2>Risk snapshot</h2></div><ShieldCheck size={18}/></div><div className="risk-empty"><div className="risk-orb"><ShieldCheck size={25}/></div><strong>{activeRisk? `${activeRisk.riskPerTradePercent}% risk per trade`:"Build your risk profile"}</strong><p>{activeRisk? `Daily loss limit: ${activeRisk.dailyLossLimitPercent}%`:"Set risk limits to keep your process consistent."}</p><button className="text-btn" onClick={()=>setTab("risk")}>Configure risk <ArrowUpRight size={14}/></button></div><div className="risk-row"><span>Max drawdown</span><strong>{money(stats.maxDrawdown,account.currency)}</strong></div><div className="risk-row"><span>Net after expenses</span><strong>{money(netAfterExpenses,account.currency)}</strong></div></div></section>
        <TradeTable trades={filteredTrades.slice(0,6)} currency={account.currency} search={search} setSearch={setSearch}/>
      </>}
      {tab==="journal" && <TradeTable trades={filteredTrades} currency={account.currency} search={search} setSearch={setSearch} onDelete={id=>{api.deleteTrade(id).then(()=>setStore(s=>({...s,trades:s.trades.filter(t=>t.id!==id)}))).catch(e=>setAuthError(e instanceof Error?e.message:"Could not delete trade."));}}/>}
      {tab==="risk" && <section className="panel form-panel"><h2>Risk profile</h2><p>These are planning limits, not automatic broker-side protections.</p><form onSubmit={saveRisk} className="settings-form"><label>Risk per trade (%)<input type="number" min="0.1" max="10" step="0.1" value={riskPct} onChange={e=>setRiskPct(e.target.value)}/></label><label>Daily loss limit (%)<input type="number" min="0.1" max="100" step="0.1" value={dailyLimit} onChange={e=>setDailyLimit(e.target.value)}/></label><button className="primary-btn" type="submit">Save risk profile</button></form>{activeRisk&&<p className="modal-note">Saved: {activeRisk.riskPerTradePercent}% per trade, {activeRisk.dailyLossLimitPercent}% daily limit.</p>}</section>}
      {tab==="accounts" && <section className="panel"><div className="panel-heading"><div><span className="panel-kicker">PORTFOLIO</span><h2>Your accounts</h2></div><button className="primary-btn" onClick={()=>setShowAccount(true)}><Plus size={16}/> Add account</button></div>{store.accounts.map(a=><div className="account-row" key={a.id}><div><strong>{a.name}</strong><p>{a.broker} · {a.currency}</p></div><strong>{money(a.initialBalance,a.currency)}</strong><button className="text-btn" onClick={()=>setAccountId(a.id)}>Select</button></div>)}</section>}
      {tab==="import" && <CsvImportPanel accountId={accountId} trades={trades} currency={account.currency} onImport={newTrades=>{(async()=>{try{for(const t of newTrades)await api.createTrade(t);setStore(s=>({...s,trades:[...newTrades,...s.trades]}));}catch(e){setAuthError(e instanceof Error?e.message:"CSV import failed.");}})();}}/>}
      {tab==="expenses" && <section className="panel form-panel"><h2>Trading expenses</h2><p>Record subscriptions, data, VPS, education, and other operating costs.</p><form onSubmit={addExpense} className="settings-form"><label>Category<select value={expenseCategory} onChange={e=>setExpenseCategory(e.target.value)}><option>Data / tools</option><option>VPS / hosting</option><option>Education</option><option>Other</option></select></label><label>Amount ({account.currency})<input type="number" min="0.01" step="0.01" value={expenseAmount} onChange={e=>setExpenseAmount(e.target.value)} required/></label><button className="primary-btn" type="submit">Add expense</button></form><div className="account-row"><strong>Total expenses</strong><strong>{money(expenses.reduce((s,e)=>s+e.amount,0),account.currency)}</strong></div>{expenses.map(e=><div className="account-row" key={e.id}><div><strong>{e.category}</strong><p>{new Date(e.date).toLocaleDateString()}</p></div><strong>{money(e.amount,account.currency)}</strong><button className="icon-btn" onClick={()=>{api.deleteExpense(e.id).then(()=>setStore(s=>({...s,expenses:s.expenses.filter(x=>x.id!==e.id)}))).catch(err=>setAuthError(err instanceof Error?err.message:"Could not delete expense."));}} aria-label="Delete expense"><Trash2 size={16}/></button></div>)}</section>}
      <footer className="page-footer"><span>MAETRADE P&L MANAGER · CLOUD WORKSPACE</span><span>Authenticated cloud storage is active. Email sign-in is enabled.</span></footer>
    </main>
    {showAdd&&<div className="modal-backdrop"><form className="trade-modal wide-modal" onSubmit={saveTrade}><div className="modal-head"><div><span className="panel-kicker">JOURNAL ENTRY</span><h2>Add a trade</h2></div><button type="button" className="icon-btn" onClick={()=>setShowAdd(false)}><X size={18}/></button></div><div className="form-grid"><label>Instrument<input value={symbol} onChange={e=>setSymbol(e.target.value)} required/></label><label>Direction<select value={side} onChange={e=>setSide(e.target.value as "BUY"|"SELL")}><option>BUY</option><option>SELL</option></select></label><label>Open date<input type="datetime-local" value={openedAt} onChange={e=>setOpenedAt(e.target.value)} required/></label><label>Close date (kosong = open)<input type="datetime-local" value={closedAt} onChange={e=>setClosedAt(e.target.value)}/></label><label>Entry price<input type="number" min="0.0000001" step="any" value={entryPrice} onChange={e=>setEntryPrice(e.target.value)} required/></label><label>Exit price<input type="number" min="0.0000001" step="any" value={exitPrice} onChange={e=>setExitPrice(e.target.value)} placeholder="Leave blank for open"/></label><label>Volume / lot<input type="number" min="0.0000001" step="any" value={volume} onChange={e=>setVolume(e.target.value)} required/></label><label>Gross P&L ({account.currency})<input type="number" step="0.01" value={grossPnl} onChange={e=>setGrossPnl(e.target.value)} placeholder="Broker reported result"/></label><label>Commission<input type="number" min="0" step="0.01" value={commission} onChange={e=>setCommission(e.target.value)}/></label><label>Swap (+ credit / - charge)<input type="number" step="0.01" value={swap} onChange={e=>setSwap(e.target.value)}/></label><label>Other fees<input type="number" min="0" step="0.01" value={otherFees} onChange={e=>setOtherFees(e.target.value)}/></label><label>Initial risk amount<input type="number" min="0.01" step="0.01" value={riskAmount} onChange={e=>setRiskAmount(e.target.value)} placeholder="Optional"/></label></div><label>Notes<textarea value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Setup, execution, lesson learned..."/></label><p className="modal-note">Net P&L = gross P&L - commission + swap - other fees. Use broker-reported gross P&L; this avoids incorrect pip/contract assumptions.</p><button className="primary-btn modal-submit" type="submit"><Plus size={16}/> Save trade</button></form></div>}
    {showAccount&&<div className="modal-backdrop"><form className="trade-modal" onSubmit={addAccount}><div className="modal-head"><h2>New trading account</h2><button type="button" className="icon-btn" onClick={()=>setShowAccount(false)}><X size={18}/></button></div><label>Account name<input name="name" required placeholder="Exness Cent"/></label><label>Broker<input name="broker" placeholder="Broker name"/></label><label>Currency<select name="currency"><option>USD</option><option>USC</option><option>IDR</option><option>EUR</option></select></label><label>Initial balance<input name="balance" type="number" min="0" step="0.01" defaultValue="0" required/></label><button className="primary-btn modal-submit" type="submit">Create account</button></form></div>}
  </div>;
}
function Metric({label,value,change,positive,icon}:{label:string;value:string;change:string;positive:boolean;icon:ReactNode}){return <div className="metric-card"><div className="metric-top"><span>{label}</span><div className="metric-icon">{icon}</div></div><div className="metric-value">{value}</div><div className={`metric-change ${positive?"is-positive":"is-negative"}`}>{positive?<ArrowUpRight size={13}/>:<ArrowDownRight size={13}/>} {change}</div></div>}
function TradeTable({trades,currency,search,setSearch,onDelete}:{trades:Trade[];currency:string;search:string;setSearch:(v:string)=>void;onDelete?:(id:string)=>void}){return <section className="panel trades-panel"><div className="panel-heading"><div><span className="panel-kicker">YOUR ACTIVITY</span><h2>Trade journal</h2></div><div className="search-box"><Search size={15}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search symbol / notes"/></div></div><div className="table-scroll"><table><thead><tr><th>INSTRUMENT</th><th>TYPE</th><th>STATUS</th><th>DATE</th><th>NET RESULT</th><th></th></tr></thead><tbody>{trades.map(t=>{const net=t.status==="CLOSED"?calculateTradeFinancials(t).netPnl:null;return <tr key={t.id}><td><strong>{t.symbol}</strong></td><td><span className={`side-pill ${t.side.toLowerCase()}`}>{t.side}</span></td><td>{t.status}</td><td className="muted-cell">{new Date(t.openedAt).toLocaleDateString()}</td><td className={net===null?"muted-cell":net>=0?"positive-text":"negative-text"}>{net===null?"Open":money(net,currency)}</td><td>{onDelete&&<button className="icon-btn" onClick={()=>onDelete(t.id)} aria-label="Delete trade"><Trash2 size={15}/></button>}</td></tr>})}{trades.length===0&&<tr><td colSpan={6} className="muted-cell">No trades yet. Add your first trade to start tracking performance.</td></tr>}</tbody></table></div><div className="table-footer"><span>{trades.length} trade records</span></div></section>}
export default App;
