import { useMemo, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import {
  Activity, ArrowDownRight, ArrowUpRight, Bell, CalendarDays, ChevronDown,
  CircleHelp, Command, CreditCard, FileUp, LayoutDashboard, Menu, Plus,
  Search, Settings2, ShieldCheck, Target, TrendingUp, Wallet, X,
} from "lucide-react";

type Trade = {
  id: number; symbol: string; side: "BUY" | "SELL"; date: string;
  result: number; fees: number; status: "WIN" | "LOSS";
};

const seedTrades: Trade[] = [
  { id: 1, symbol: "XAUUSD", side: "BUY", date: "Today, 10:42", result: 84.5, fees: 2.4, status: "WIN" },
  { id: 2, symbol: "EURUSD", side: "SELL", date: "Today, 09:18", result: 42.2, fees: 1.8, status: "WIN" },
  { id: 3, symbol: "GBPUSD", side: "BUY", date: "Yesterday", result: -31.6, fees: 1.9, status: "LOSS" },
  { id: 4, symbol: "XAUUSD", side: "SELL", date: "Dec 14, 2026", result: 126.8, fees: 3.2, status: "WIN" },
];

const money = (value: number) => new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD", maximumFractionDigits: 2,
}).format(value);

function App() {
  const [trades, setTrades] = useState(seedTrades);
  const [period, setPeriod] = useState("7D");
  const [showAdd, setShowAdd] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [symbol, setSymbol] = useState("XAUUSD");
  const [side, setSide] = useState<"BUY" | "SELL">("BUY");
  const [pnl, setPnl] = useState("");

  const net = useMemo(() => trades.reduce((sum, t) => sum + t.result - t.fees, 0), [trades]);
  const wins = trades.filter((t) => t.status === "WIN").length;
  const winRate = trades.length ? (wins / trades.length) * 100 : 0;
  const grossWins = trades.filter((t) => t.result > 0).reduce((s, t) => s + t.result, 0);
  const grossLosses = Math.abs(trades.filter((t) => t.result < 0).reduce((s, t) => s + t.result, 0));
  const profitFactor = grossLosses ? grossWins / grossLosses : grossWins ? Infinity : 0;

  function addTrade(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = Number(pnl);
    if (!Number.isFinite(value)) return;
    setTrades((current) => [{
      id: Date.now(), symbol: symbol.toUpperCase(), side, date: "Just now",
      result: value, fees: 0, status: value >= 0 ? "WIN" : "LOSS",
    }, ...current]);
    setPnl("");
    setShowAdd(false);
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNav ? "sidebar-open" : ""}`}>
        <div className="brand"><div className="brand-mark">M</div><div><strong>MAETRADE</strong><span>TRADING JOURNAL</span></div><button className="icon-btn mobile-close" onClick={() => setMobileNav(false)} aria-label="Close menu"><X size={18}/></button></div>
        <div className="workspace-label">WORKSPACE</div>
        <nav>
          <a className="nav-item active" href="#overview"><LayoutDashboard size={18}/> Overview</a>
          <a className="nav-item" href="#journal"><Activity size={18}/> Trade journal</a>
          <a className="nav-item" href="#analytics"><TrendingUp size={18}/> Analytics</a>
          <a className="nav-item" href="#risk"><ShieldCheck size={18}/> Risk manager</a>
          <a className="nav-item" href="#accounts"><Wallet size={18}/> Accounts</a>
        </nav>
        <div className="workspace-label tools-label">TOOLS</div>
        <nav>
          <a className="nav-item" href="#import"><FileUp size={18}/> Import statement</a>
          <a className="nav-item" href="#expenses"><CreditCard size={18}/> Expenses</a>
        </nav>
        <div className="sidebar-bottom"><div className="upgrade-card"><div className="upgrade-icon"><Target size={18}/></div><strong>Trade with intention.</strong><p>Measure the process, not just the outcome.</p></div><a className="nav-item" href="#settings"><Settings2 size={18}/> Settings</a><div className="profile"><div className="avatar">M</div><div><strong>My workspace</strong><span>Local preview</span></div><ChevronDown size={15}/></div></div>
      </aside>

      {mobileNav && <button className="mobile-scrim" onClick={() => setMobileNav(false)} aria-label="Close navigation"/>}
      <main className="main-area" id="overview">
        <header className="topbar"><div className="topbar-left"><button className="icon-btn mobile-menu" onClick={() => setMobileNav(true)} aria-label="Open menu"><Menu size={20}/></button><span className="breadcrumb">Workspace <span>/</span> Overview</span></div><div className="top-actions"><div className="search-box"><Search size={15}/><span>Search anything</span><kbd>⌘ K</kbd></div><button className="icon-btn" aria-label="Help"><CircleHelp size={18}/></button><button className="icon-btn notification" aria-label="Notifications"><Bell size={18}/></button><div className="top-avatar">M</div></div></header>

        <section className="page-heading"><div><div className="eyebrow"><span className="live-dot"/> PERSONAL TRADING OS</div><h1>Performance overview</h1><p>Your edge is built one decision at a time. Track it here.</p></div><div className="heading-actions"><button className="secondary-btn" onClick={() => setPeriod(period === "7D" ? "30D" : period === "30D" ? "90D" : "7D")}><CalendarDays size={16}/>{period}<ChevronDown size={14}/></button><button className="primary-btn" onClick={() => setShowAdd(true)}><Plus size={17}/> Add trade</button></div></section>

        <section className="metrics-grid">
          <Metric label="NET P&L" value={money(net)} change="After recorded fees" positive={net >= 0} icon={<Wallet size={17}/>} />
          <Metric label="WIN RATE" value={`${winRate.toFixed(1)}%`} change={`${wins} wins / ${trades.length} trades`} positive icon={<Target size={17}/>} />
          <Metric label="PROFIT FACTOR" value={Number.isFinite(profitFactor) ? profitFactor.toFixed(2) : "∞"} change="Gross profit / gross loss" positive={profitFactor >= 1} icon={<Activity size={17}/>} />
          <Metric label="TOTAL TRADES" value={String(trades.length).padStart(2, "0")} change="Closed positions" positive icon={<TrendingUp size={17}/>} />
        </section>

        <section className="content-grid">
          <div className="panel equity-panel" id="analytics"><div className="panel-heading"><div><span className="panel-kicker">PERFORMANCE</span><h2>Equity overview</h2></div><button className="more-btn">•••</button></div><div className="equity-value">{money(net)} <span className="positive-chip"><ArrowUpRight size={13}/> Net result</span></div><div className="chart-wrap"><svg viewBox="0 0 680 190" preserveAspectRatio="none" role="img" aria-label="Illustrative equity curve preview"><defs><linearGradient id="areaFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#a78bfa" stopOpacity=".28"/><stop offset="100%" stopColor="#a78bfa" stopOpacity="0"/></linearGradient></defs><path d="M0 153 C35 146 42 132 76 139 S126 116 160 123 S210 96 244 111 S286 86 324 98 S365 66 405 81 S452 56 485 70 S535 43 570 55 S632 20 680 27 L680 190 L0 190Z" fill="url(#areaFill)"/><path d="M0 153 C35 146 42 132 76 139 S126 116 160 123 S210 96 244 111 S286 86 324 98 S365 66 405 81 S452 56 485 70 S535 43 570 55 S632 20 680 27" fill="none" stroke="#a78bfa" strokeWidth="2.5" vectorEffect="non-scaling-stroke"/></svg><div className="chart-grid"><span>+400</span><span>+300</span><span>+200</span><span>+100</span><span>0</span></div></div><div className="chart-labels"><span>DEC 10</span><span>DEC 12</span><span>DEC 14</span><span>DEC 16</span></div><div className="chart-foot"><span><i className="legend-dot"/> Cumulative net P&L</span><span>Illustrative preview data</span></div></div>

          <div className="panel breakdown-panel" id="risk"><div className="panel-heading"><div><span className="panel-kicker">DISCIPLINE</span><h2>Risk snapshot</h2></div><div className="status-icon"><ShieldCheck size={17}/></div></div><div className="risk-empty"><div className="risk-orb"><Target size={25}/></div><strong>Build your risk profile</strong><p>Set a risk-per-trade limit and daily loss threshold to keep your process consistent.</p><button className="text-btn">Configure risk <ArrowUpRight size={14}/></button></div><div className="risk-row"><span>Risk per trade</span><strong>Not set</strong></div><div className="risk-row"><span>Daily loss limit</span><strong>Not set</strong></div></div>
        </section>

        <section className="panel trades-panel" id="journal"><div className="panel-heading"><div><span className="panel-kicker">YOUR ACTIVITY</span><h2>Recent trades</h2></div><div className="trade-heading-actions"><button className="secondary-btn compact"><span className="filter-dot"/> All trades <ChevronDown size={13}/></button><button className="text-btn" onClick={() => setShowAdd(true)}>View journal <ArrowUpRight size={14}/></button></div></div><div className="table-scroll"><table><thead><tr><th>INSTRUMENT</th><th>TYPE</th><th>DATE</th><th>NET RESULT</th><th>STATUS</th></tr></thead><tbody>{trades.slice(0, 5).map((trade) => <tr key={trade.id}><td><div className="instrument"><span className="instrument-icon">{trade.symbol.slice(0, 1)}</span><strong>{trade.symbol}</strong></div></td><td><span className={`side-pill ${trade.side.toLowerCase()}`}>{trade.side}</span></td><td className="muted-cell">{trade.date}</td><td className={trade.result - trade.fees >= 0 ? "positive-text" : "negative-text"}>{trade.result - trade.fees >= 0 ? "+" : ""}{money(trade.result - trade.fees)}</td><td><span className={`result-pill ${trade.status.toLowerCase()}`}>{trade.status === "WIN" ? <ArrowUpRight size={12}/> : <ArrowDownRight size={12}/>} {trade.status}</span></td></tr>)}</tbody></table></div><div className="table-footer"><span>Showing {Math.min(trades.length, 5)} of {trades.length} trades</span><button className="text-btn">See all trades <ArrowUpRight size={13}/></button></div></section>
        <footer className="page-footer"><span>MAETRADE P&L MANAGER <span className="footer-sep">•</span> FOUNDATION BUILD</span><span><Command size={12}/> Made for deliberate traders</span></footer>
      </main>

      {showAdd && <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setShowAdd(false); }}><form className="trade-modal" onSubmit={addTrade}><div className="modal-head"><div><span className="panel-kicker">JOURNAL ENTRY</span><h2>Add a trade</h2></div><button type="button" className="icon-btn" onClick={() => setShowAdd(false)} aria-label="Close"><X size={18}/></button></div><label>Instrument<input value={symbol} onChange={(e) => setSymbol(e.target.value)} required placeholder="e.g. XAUUSD"/></label><label>Direction<select value={side} onChange={(e) => setSide(e.target.value as "BUY" | "SELL")}><option>BUY</option><option>SELL</option></select></label><label>Net result (USD)<input value={pnl} onChange={(e) => setPnl(e.target.value)} type="number" step="0.01" required placeholder="e.g. 25.50"/></label><p className="modal-note">Foundation preview: this entry is stored in temporary page state only. Secure database sync and fee breakdown come in the next phase.</p><button className="primary-btn modal-submit" type="submit"><Plus size={16}/> Save trade</button></form></div>}
    </div>
  );
}

function Metric({ label, value, change, positive, icon }: { label: string; value: string; change: string; positive: boolean; icon: ReactNode }) {
  return <div className="metric-card"><div className="metric-top"><span>{label}</span><div className="metric-icon">{icon}</div></div><div className="metric-value">{value}</div><div className={`metric-change ${positive ? "is-positive" : "is-negative"}`}><span className="change-indicator">{positive ? <ArrowUpRight size={13}/> : <ArrowDownRight size={13}/>}</span>{change}</div></div>;
}

export default App;