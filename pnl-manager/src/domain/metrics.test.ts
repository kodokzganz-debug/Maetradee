import { describe, expect, it } from "vitest";
import { buildEquityCurve, calculatePerformance, calculateTradeFinancials } from "./metrics";
import type { Trade } from "./types";

const trade = (overrides: Partial<Trade> = {}): Trade => ({
  id: "t1", accountId: "a1", symbol: "XAUUSD", side: "BUY", status: "CLOSED",
  openedAt: "2026-12-01T10:00:00.000Z", closedAt: "2026-12-01T11:00:00.000Z",
  entryPrice: 2000, exitPrice: 2010, volume: 0.01, grossPnl: 100,
  commission: 2, swap: -1, otherFees: 1, riskAmount: 25, source: "MANUAL",
  ...overrides,
});

describe("calculateTradeFinancials", () => {
  it("subtracts costs and applies signed swap", () => {
    expect(calculateTradeFinancials(trade())).toMatchObject({
      grossPnl: 100, commission: 2, swap: -1, otherFees: 1, netPnl: 96,
    });
  });
  it("treats positive swap as a credit", () => {
    expect(calculateTradeFinancials(trade({ swap: 3 })).netPnl).toBe(100);
  });
  it("rejects negative expense fields", () => {
    expect(() => calculateTradeFinancials(trade({ commission: -2 }))).toThrow();
  });
});

describe("performance analytics", () => {
  it("calculates win rate, profit factor, expectancy and realized R", () => {
    const trades = [
      trade({ id: "1", grossPnl: 100, commission: 0, swap: 0, otherFees: 0, riskAmount: 50 }),
      trade({ id: "2", grossPnl: -40, commission: 0, swap: 0, otherFees: 0, riskAmount: 20 }),
      trade({ id: "3", grossPnl: 0, commission: 0, swap: 0, otherFees: 0, riskAmount: 10 }),
    ];
    const stats = calculatePerformance(trades, 1000);
    expect(stats.winRate).toBeCloseTo(100 / 3, 10);
    expect(stats).toMatchObject({
      closedTrades: 3, wins: 1, losses: 1, breakeven: 1,
      grossProfit: 100, grossLoss: 40,
      netPnl: 60, profitFactor: 2.5, expectancy: 20, averageRealizedR: 0,
    });
  });
  it("returns null profit factor when there are profits but no losses", () => {
    expect(calculatePerformance([trade({ grossPnl: 10, commission: 0, swap: 0, otherFees: 0 })]).profitFactor).toBeNull();
  });
  it("excludes open positions from closed-trade statistics", () => {
    expect(calculatePerformance([trade({ status: "OPEN", closedAt: undefined })]).closedTrades).toBe(0);
  });
  it("builds chronological equity and peak-to-trough drawdown", () => {
    const trades = [
      trade({ id: "b", closedAt: "2026-12-03T00:00:00.000Z", grossPnl: -50, commission: 0, swap: 0, otherFees: 0 }),
      trade({ id: "a", closedAt: "2026-12-02T00:00:00.000Z", grossPnl: 100, commission: 0, swap: 0, otherFees: 0 }),
    ];
    const curve = buildEquityCurve(trades, 1000);
    expect(curve.map((point) => point.equity)).toEqual([1100, 1050]);
    expect(curve[1].drawdown).toBe(50);
    expect(curve[1].drawdownPercent).toBeCloseTo(4.54545, 4);
  });
});
