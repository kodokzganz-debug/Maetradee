export type TradeSide = "BUY" | "SELL";
export type TradeStatus = "OPEN" | "CLOSED";

export interface TradingAccount {
  id: string;
  name: string;
  broker: string;
  accountNumberLabel?: string;
  currency: string;
  initialBalance: number;
  createdAt: string;
}

export interface Trade {
  id: string;
  accountId: string;
  symbol: string;
  side: TradeSide;
  status: TradeStatus;
  openedAt: string;
  closedAt?: string;
  entryPrice: number;
  exitPrice?: number;
  volume: number;
  /** Broker-reported gross result in the account currency. */
  grossPnl?: number;
  /** Positive expense amount. Always subtracted from gross P&L. */
  commission: number;
  /** Signed adjustment: positive is credit, negative is a charge. */
  swap: number;
  /** Positive expense amount. Always subtracted from gross P&L. */
  otherFees: number;
  /** Initial monetary risk, in account currency, for realized-R calculations. */
  riskAmount?: number;
  notes?: string;
  tags?: string[];
  source: "MANUAL" | "IMPORT";
  externalId?: string;
}

export interface TradingExpense {
  id: string;
  accountId: string;
  date: string;
  category: string;
  description: string;
  amount: number;
}

export interface RiskProfile {
  accountId: string;
  riskPerTradePercent: number;
  dailyLossLimitPercent: number;
  maxOpenPositions: number;
}

export interface TradeFinancials {
  grossPnl: number;
  commission: number;
  swap: number;
  otherFees: number;
  netPnl: number;
}

export interface EquityPoint {
  tradeId: string;
  date: string;
  netPnl: number;
  equity: number;
  peakEquity: number;
  drawdown: number;
  drawdownPercent: number;
}

export interface PerformanceStats {
  closedTrades: number;
  wins: number;
  losses: number;
  breakeven: number;
  winRate: number;
  grossProfit: number;
  grossLoss: number;
  netPnl: number;
  profitFactor: number | null;
  expectancy: number;
  averageRealizedR: number | null;
  maxDrawdown: number;
  maxDrawdownPercent: number;
}
