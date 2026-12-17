import { useState } from "react";
import { FileUp, CheckCircle2, AlertTriangle } from "lucide-react";
import { previewCsvImport, type CsvField, type CsvMapping, type CsvPreview } from "../domain/csvImport";
import type { Trade } from "../domain/types";

const fields: { key: CsvField; label: string; required?: boolean; aliases: string[] }[] = [
  { key: "externalId", label: "Ticket / ID", aliases: ["ticket", "positionid", "order", "dealid", "id"] },
  { key: "symbol", label: "Symbol", required: true, aliases: ["symbol", "instrument", "pair", "asset"] },
  { key: "side", label: "Direction", required: true, aliases: ["type", "side", "direction"] },
  { key: "openedAt", label: "Open time", required: true, aliases: ["opentime", "openedat", "opendate", "time"] },
  { key: "closedAt", label: "Close time", aliases: ["closetime", "closedat", "closedate"] },
  { key: "entryPrice", label: "Entry price", required: true, aliases: ["openprice", "entryprice", "priceopen"] },
  { key: "exitPrice", label: "Exit price", aliases: ["closeprice", "exitprice", "priceclose"] },
  { key: "volume", label: "Volume / lots", required: true, aliases: ["lots", "volume", "size"] },
  { key: "grossPnl", label: "Gross P&L", aliases: ["profit", "grosspnl", "pnl", "netprofit"] },
  { key: "commission", label: "Commission", aliases: ["commission", "commissions"] },
  { key: "swap", label: "Swap", aliases: ["swap", "rollover"] },
  { key: "otherFees", label: "Other fees", aliases: ["fees", "otherfees", "charges"] },
];
const norm = (s: string) => s.toLowerCase().replace(/[\\s._-]+/g, "");
type Props = { accountId: string; trades: Trade[]; currency: string; onImport: (trades: Trade[]) => void };

export default function CsvImportPanel({ accountId, trades, currency, onImport }: Props) {
  const [csv, setCsv] = useState("");
  const [fileName, setFileName] = useState("");
  const [mapping, setMapping] = useState<CsvMapping>({});
  const [preview, setPreview] = useState<CsvPreview | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  async function loadFile(file?: File) {
    if (!file) return;
    setError(""); setMessage(""); setPreview(null); setFileName(file.name);
    try {
      const text = await file.text();
      setCsv(text);
      const first = text.replace(/^\\uFEFF/, "").split(/\\r?\\n/, 1)[0] ?? "";
      const detected = first.split(",").map(x => x.trim().replace(/^"|"$/g, ""));
      setHeaders(detected);
      const next: CsvMapping = {};
      for (const field of fields) {
        const match = detected.find(h => field.aliases.includes(norm(h)));
        if (match) next[field.key] = match;
      }
      setMapping(next);
    } catch { setError("File tidak bisa dibaca. Coba ekspor ulang sebagai CSV UTF-8."); }
  }
  function makePreview() {
    try {
      const result = previewCsvImport(csv, mapping, accountId, trades.map(t => t.externalId ?? "").filter(Boolean));
      setPreview(result); setError(""); setMessage("");
    } catch (e) { setPreview(null); setError(e instanceof Error ? e.message : "CSV tidak valid."); }
  }
  function importValid() {
    if (!preview) return;
    const selected = preview.rows.flatMap(row => row.trade ? [{
      ...row.trade, id: globalThis.crypto?.randomUUID?.() ?? `import-${Date.now()}-${row.line}`,
      accountId, source: "IMPORT" as const,
    }] : []) as Trade[];
    if (!selected.length) return;
    onImport(selected); setMessage(`${selected.length} trade berhasil ditambahkan ke akun ini.`);
    setCsv(""); setFileName(""); setPreview(null); setHeaders([]); setMapping({});
  }
  return <section className="panel form-panel csv-import-panel">
    <div className="panel-heading"><div><span className="panel-kicker">BROKER STATEMENT</span><h2>Import CSV</h2></div><FileUp size={20}/></div>
    <p>Upload statement broker, cocokkan kolom, periksa duplikat dan validasi sebelum menyimpan. Data hanya masuk ke akun aktif ({currency}).</p>
    <label className="csv-file">Pilih file CSV<input type="file" accept=".csv,text/csv" onChange={e=>loadFile(e.target.files?.[0])}/></label>
    {fileName && <p className="csv-file-name">File: {fileName}</p>}
    {headers.length > 0 && <><h3>Column mapping</h3><div className="csv-mapping-grid">{fields.map(field=><label key={field.key}>{field.label}{field.required && <span> *</span>}<select value={mapping[field.key] ?? ""} onChange={e=>setMapping(m=>({...m,[field.key]:e.target.value || undefined}))}><option value="">Not mapped</option>{headers.map(h=><option key={h} value={h}>{h}</option>)}</select></label>)}</div><button className="primary-btn" onClick={makePreview}>Generate preview</button></>}
    {error && <p className="csv-error"><AlertTriangle size={15}/>{error}</p>}
    {message && <p className="csv-success"><CheckCircle2 size={15}/>{message}</p>}
    {preview && <><div className="csv-counts"><span>{preview.validCount} valid</span><span>{preview.invalidCount} invalid</span><span>{preview.duplicateCount} duplicates</span></div><div className="table-scroll"><table><thead><tr><th>LINE</th><th>SYMBOL</th><th>SIDE</th><th>RESULT</th><th>VALIDATION</th></tr></thead><tbody>{preview.rows.map(row=><tr key={row.line}><td>{row.line}</td><td>{row.trade?.symbol ?? row.values[mapping.symbol ?? ""] ?? "—"}</td><td>{row.trade?.side ?? "—"}</td><td>{row.trade?.grossPnl === undefined ? "Open" : row.trade.grossPnl.toLocaleString("en-US")}</td><td className={row.errors.length ? "csv-error-text" : "positive-text"}>{row.errors.length ? row.errors.join("; ") : "Ready"}</td></tr>)}</tbody></table></div><button className="primary-btn" disabled={preview.validCount===0} onClick={importValid}>Import {preview.validCount} valid trades</button></>}
    <p className="modal-note">Catatan: parser saat ini menerima CSV delimiter koma. Gross P&L harus berasal dari laporan broker. Commission dan other fees diubah menjadi nilai biaya positif; swap mempertahankan tanda plus/minus.</p>
  </section>;
}
