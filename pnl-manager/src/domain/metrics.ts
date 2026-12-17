import type { EquityPoint, PerformanceStats, Trade, TradeFinancials } from "./types";

const finite = (value: number, field: string): number => {
  if (!Number.isFinite(value)) throw new Error(`${field} must be a finite number`);
  return value;
};

export function calculateTradeFinancials(trade: Pick<Trade, "grossPnl" | "commission" | "swap" | "otherFees">): TradeFinancials {
  const grossPnl = finite(trade.grossPnl ?? 0, "grossPnl");
  const commission = finite(trade.commission, "commission");
  const swap = finite(trade.swap, "swap");
  const otherFees = finite(trade.otherFees, "otherFees");
  if (commission < 0 || otherFees < 0) {
    throw new Error("commission and otherFees must be non-negative expenses");
  }
  return {
    grossPnl,
    commission,
    swap,
    otherFees,
    netPnl: grossPnl - commission + swap - otherFees,
  };
}

export function buildEquityCurve(trades: Trade[], initialBalance: number): EquityPoint[] {
  finite(initialBalance, "initialBalance");
  if (initialBalance < 0) throw new Error("initialBalance cannot be negative");

  const closed = trades
    .filter((trade) => trade.status === "CLOSED" && Boolean(trade.closedAt))
    .slice()
    .sort((a, b) => {
      const dateDiff = new Date(a.closedAt as string).getTime() - new Date(b.closedAt as string).getTime();
      return dateDiff || a.id.localeCompare(b.id);
    });

  let equity = initialBalance;
  let peakEquity = initialBalance;
  return closed.map((trade) => {
    const netPnl = calculateTradeFinancials(trade).netPnl;
    equity += netPnl;
    peakEquity = Math.max(peakEquity, equity);
    const drawdown = peakEquity - equity;
    return {
      tradeId: trade.id,
      date: trade.closedAt as string,
      netPnl,
      equity,
      peakEquity,
      drawdown,
      drawdownPercent: peakEquity > 0 ? (drawdown / peakEquity) * 100 : 0,
    };
  });
}

export function calculatePerformance(trades: Trade[], initialBalance = 0): PerformanceStats {
  const closed = trades.filter((trade) => trade.status === "CLOSED");
  const results = closed.map((trade) => ({
    trade,
    ...calculateTradeFinancials(trade),
  }));
  const wins = results.filter((item) => item.netPnl > 0);
  const losses = results.filter((item) => item.netPnl < 0);
  const breakeven = results.length - wins.length - losses.length;
  const grossProfit = wins.reduce((sum, item) => sum + item.netPnl, 0);
  const grossLoss = Math.abs(losses.reduce((sum, item) => sum + item.netPnl, 0));
  const netPnl = results.reduce((sum, item) => sum + item.netPnl, 0);
  const equity = buildEquityCurve(closed, initialBalance);
  const maxDrawdown = equity.reduce((max, point) => Math.max(max, point.drawdown), 0);
  const maxDrawdownPercent = equity.reduce((max, point) => Math.max(max, point.drawdownPercent), 0);
  const realizedR = results
    .filter((item) => item.trade.riskAmount !== undefined && item.trade.riskAmount > 0)
    .map((item) => item.netPnl / (item.trade.riskAmount as number));

  return {
    closedTrades: results.length,
    wins: wins.length,
    losses: losses.length,
    breakeven,
    winRate: results.length ? (wins.length / results.length) * 100 : 0,
    grossProfit,
    grossLoss,
    netPnl,
    profitFactor: grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? null : 0,
    expectancy: results.length ? netPnl / results.length : 0,
    averageRealizedR: realizedR.length ? realizedR.reduce((sum, value) => sum + value, 0) / realizedR.length : null,
    maxDrawdown,
    maxDrawdownPercent,
  };
}
