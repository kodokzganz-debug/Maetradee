import { describe, expect, it } from "vitest";
import { parseCsvText, previewCsvImport } from "./csvImport";

const mapping = {
  externalId: "Ticket", symbol: "Symbol", side: "Type", openedAt: "Open Time",
  closedAt: "Close Time", entryPrice: "Open Price", exitPrice: "Close Price",
  volume: "Lots", grossPnl: "Profit", commission: "Commission", swap: "Swap",
};

describe("CSV import preview", () => {
  it("parses quoted commas and escaped quotes", () => {
    expect(parseCsvText('Name,Note\nGold,"breakout, ""A"" setup"')).toEqual([
      ["Name", "Note"], ["Gold", 'breakout, "A" setup'],
    ]);
  });
  it("maps valid closed trades and normalizes direction", () => {
    const csv = "Ticket,Symbol,Type,Open Time,Close Time,Open Price,Close Price,Lots,Profit,Commission,Swap\n1,XAUUSD,LONG,2026-12-01 10:00,2026-12-01 11:00,2000,2010,0.01,25,-1,-0.2";
    const preview = previewCsvImport(csv, mapping, "account-1");
    expect(preview.validCount).toBe(1);
    expect(preview.rows[0].trade).toMatchObject({ symbol: "XAUUSD", side: "BUY", status: "CLOSED", grossPnl: 25, commission: 0, swap: -0.2 });
  });
  it("flags existing external IDs and duplicate rows", () => {
    const csv = "Ticket,Symbol,Type,Open Time,Close Time,Open Price,Close Price,Lots,Profit\n1,XAUUSD,BUY,2026-12-01,2026-12-02,2000,2010,0.01,25\n1,XAUUSD,BUY,2026-12-01,2026-12-02,2000,2010,0.01,25";
    const preview = previewCsvImport(csv, mapping, "account-1", ["1"]);
    expect(preview.duplicateCount).toBe(2);
    expect(preview.validCount).toBe(0);
  });
});
