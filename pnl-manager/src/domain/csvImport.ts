import type { Trade, TradeSide } from "./types";

export type CsvField = "externalId" | "symbol" | "side" | "openedAt" | "closedAt" | "entryPrice" | "exitPrice" | "volume" | "grossPnl" | "commission" | "swap" | "otherFees";
export type CsvMapping = Partial<Record<CsvField, string>>;

export interface CsvPreviewRow {
  line: number;
  values: Record<string, string>;
  trade: Omit<Trade, "id" | "accountId" | "source"> | null;
  errors: string[];
  duplicateKey: string | null;
}

export interface CsvPreview {
  headers: string[];
  rows: CsvPreviewRow[];
  validCount: number;
  invalidCount: number;
  duplicateCount: number;
}

export function parseCsvText(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const source = input.replace(/^\uFEFF/, "");

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (char === '"') {
      if (quoted && source[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === "," && !quoted) {
      row.push(cell.trim());
      cell = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && source[i + 1] === "\n") i += 1;
      row.push(cell.trim());
      if (row.some((value) => value.length > 0)) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }

  if (quoted) throw new Error("CSV contains an unclosed quoted field");
  row.push(cell.trim());
  if (row.some((value) => value.length > 0)) rows.push(row);
  return rows;
}

const normalizeHeader = (value: string) => value.trim().toLowerCase().replace(/[\s._-]+/g, "");
const parseNumber = (value: string | undefined): number | undefined => {
  if (value === undefined || value.trim() === "") return undefined;
  const cleaned = value.replace(/[$€£¥\s]/g, "").replace(/,/g, "");
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : undefined;
};

export function previewCsvImport(
  csv: string,
  mapping: CsvMapping,
  accountId: string,
  existingExternalIds: string[] = [],
): CsvPreview {
  const matrix = parseCsvText(csv);
  if (matrix.length < 2) throw new Error("CSV must contain a header and at least one data row");

  const headers = matrix[0].map((header) => header.trim());
  const normalizedToHeader = new Map(headers.map((header) => [normalizeHeader(header), header]));
  const resolved = Object.fromEntries(
    Object.entries(mapping).map(([field, header]) => [field, normalizedToHeader.get(normalizeHeader(header ?? ""))]),
  ) as Partial<Record<CsvField, string>>;

  const get = (record: Record<string, string>, field: CsvField) => {
    const header = resolved[field];
    return header ? record[header] : undefined;
  };

  const existing = new Set(existingExternalIds.filter(Boolean));
  const seen = new Set<string>();
  const rows = matrix.slice(1).map((cells, index): CsvPreviewRow => {
    const values = Object.fromEntries(headers.map((header, column) => [header, cells[column] ?? ""]));
    const errors: string[] = [];
    const symbol = get(values, "symbol")?.trim().toUpperCase() ?? "";
    const sideRaw = get(values, "side")?.trim().toUpperCase() ?? "";
    const side: TradeSide | null = ["BUY", "LONG"].includes(sideRaw) ? "BUY" : ["SELL", "SHORT"].includes(sideRaw) ? "SELL" : null;
    const openedAt = get(values, "openedAt") ?? "";
    const closedAt = get(values, "closedAt") || undefined;
    const entryPrice = parseNumber(get(values, "entryPrice"));
    const exitPrice = parseNumber(get(values, "exitPrice"));
    const volume = parseNumber(get(values, "volume"));
    const grossPnl = parseNumber(get(values, "grossPnl"));
    const commission = parseNumber(get(values, "commission")) ?? 0;
    const swap = parseNumber(get(values, "swap")) ?? 0;
    const otherFees = parseNumber(get(values, "otherFees")) ?? 0;
    const externalId = get(values, "externalId")?.trim() || undefined;

    if (!symbol) errors.push("Missing symbol");
    if (!side) errors.push("Direction must be BUY/LONG or SELL/SHORT");
    if (!openedAt || Number.isNaN(Date.parse(openedAt))) errors.push("Invalid open date");
    if (entryPrice === undefined || entryPrice <= 0) errors.push("Entry price must be greater than zero");
    if (volume === undefined || volume <= 0) errors.push("Volume must be greater than zero");
    if (closedAt && Number.isNaN(Date.parse(closedAt))) errors.push("Invalid close date");
    if (closedAt && (exitPrice === undefined || exitPrice <= 0)) errors.push("Closed trade requires a valid exit price");
    if (grossPnl === undefined && closedAt) errors.push("Closed trade requires broker-reported gross P&L");
    if (commission < 0 || otherFees < 0) errors.push("Commission and other fees cannot be negative");

    const duplicateKey = externalId
      ? `external:${externalId}`
      : `composite:${[symbol, sideRaw, openedAt, entryPrice, volume, closedAt ?? ""].join("|")}`;
    if (externalId && existing.has(externalId)) errors.push("Trade already exists in this account");
    if (seen.has(duplicateKey)) errors.push("Duplicate row in this CSV");
    seen.add(duplicateKey);

    const trade = errors.length || !side || entryPrice === undefined || volume === undefined
      ? null
      : {
          symbol, side, status: closedAt ? "CLOSED" as const : "OPEN" as const,
          openedAt, closedAt, entryPrice, exitPrice, volume, grossPnl,
          commission, swap, otherFees, source: "IMPORT" as const,
          externalId, accountId,
        };
    return { line: index + 2, values, trade, errors, duplicateKey };
  });

  return {
    headers,
    rows,
    validCount: rows.filter((row) => row.trade !== null).length,
    invalidCount: rows.filter((row) => row.trade === null).length,
    duplicateCount: rows.filter((row) => row.errors.some((error) => error.toLowerCase().includes("duplicate") || error.toLowerCase().includes("already exists"))).length,
  };
}
