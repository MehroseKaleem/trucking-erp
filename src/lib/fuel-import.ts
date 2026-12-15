// Reading fuel card files (CSV exports and PDF statements such as Mudflap, EFS, Comdata).
// The office sees a preview and can fix any row before saving; nothing is saved by itself.

export type ImportRow = {
  date: string; // yyyy-MM-dd
  unit: string | null; // truck / trailer unit number as printed
  cardLast4: string | null;
  location: string;
  state: string | null;
  product: string; // "Diesel", "DEF", "Reefer", store item …
  kind: "FUEL" | "NON_FUEL" | "REEFER";
  gallons: number | null;
  pricePerGallon: number | null;
  totalCents: number;
  odometer: number | null;
};

const num = (s: string | undefined) => {
  if (s == null) return NaN;
  const n = Number(String(s).replace(/[$,\s]/g, "").replace(/^\((.*)\)$/, "-$1"));
  return Number.isFinite(n) ? n : NaN;
};

export function toIsoDay(s: string): string | null {
  const t = s.trim();
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  return null;
}

export function kindOf(product: string): ImportRow["kind"] {
  const p = product.toLowerCase();
  if (/reefer|rfr/.test(p)) return "REEFER";
  if (/def|oil|store|merch|scale|wash|parking|lub|grocery|other|non/.test(p)) return "NON_FUEL";
  return "FUEL";
}

/** Split one CSV line (quotes allowed). */
function splitCsv(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

const COLS: Record<keyof Omit<ImportRow, "kind" | "totalCents">, RegExp> & { total: RegExp; city: RegExp } = {
  date: /^(trans(action)?\s*)?date|^date|posted/i,
  unit: /unit|truck|vehicle|tractor|trailer|equip/i,
  cardLast4: /card/i,
  location: /location|merchant|station|site|truck\s*stop|vendor|name/i,
  city: /^city/i,
  state: /^st(ate)?$|state|prov/i,
  product: /product|item|fuel\s*type|type|description|desc/i,
  gallons: /gal|qty|quantity|units|volume/i,
  pricePerGallon: /ppu|price|unit\s*price|per\s*gal|rate/i,
  total: /total|amount|net|charged|cost/i,
  odometer: /odo|mileage|hub/i,
};

export function parseFuelCsv(text: string): { rows: ImportRow[]; problems: string[] } {
  const lines = text.replace(/\r/g, "").split("\n").filter((l) => l.trim());
  const problems: string[] = [];
  const headerAt = lines.findIndex((l) => /date/i.test(l) && /(gal|qty|amount|total)/i.test(l));
  if (headerAt < 0) return { rows: [], problems: ["Could not find a header row with Date and Gallons / Amount columns."] };
  const head = splitCsv(lines[headerAt]);
  const find = (re: RegExp, not?: RegExp) => head.findIndex((h) => re.test(h) && !(not && not.test(h)));
  const idx = {
    date: find(COLS.date), unit: find(COLS.unit, /card/i), card: find(COLS.cardLast4), location: find(COLS.location, /city|state/i), city: find(COLS.city),
    state: find(COLS.state), product: find(COLS.product, /card|unit/i), gallons: find(COLS.gallons, /price|ppu/i), ppg: find(COLS.pricePerGallon, /total/i),
    total: (() => { const all = head.map((h, i) => (COLS.total.test(h) && !/price|ppu|disc/i.test(h) ? i : -1)).filter((i) => i >= 0); return all.length ? all[all.length - 1] : -1; })(),
    odo: find(COLS.odometer),
  };
  const rows: ImportRow[] = [];
  for (const [n, line] of lines.slice(headerAt + 1).entries()) {
    const c = splitCsv(line);
    const date = idx.date >= 0 ? toIsoDay(c[idx.date] ?? "") : null;
    if (!date) continue; // totals / blank lines
    const gallons = idx.gallons >= 0 ? num(c[idx.gallons]) : NaN;
    const ppg = idx.ppg >= 0 ? num(c[idx.ppg]) : NaN;
    let total = idx.total >= 0 ? num(c[idx.total]) : NaN;
    if (!Number.isFinite(total) && Number.isFinite(gallons) && Number.isFinite(ppg)) total = gallons * ppg;
    if (!Number.isFinite(total)) { problems.push(`Line ${headerAt + n + 2}: no amount`); continue; }
    const product = idx.product >= 0 ? c[idx.product] || "Diesel" : "Diesel";
    const card = idx.card >= 0 ? (c[idx.card].match(/(\d{4})\D*$/)?.[1] ?? null) : null;
    const loc = [idx.location >= 0 ? c[idx.location] : "", idx.city >= 0 ? c[idx.city] : ""].filter(Boolean).join(", ") || "Fuel card purchase";
    rows.push({
      date, unit: idx.unit >= 0 ? c[idx.unit] || null : null, cardLast4: card, location: loc, state: idx.state >= 0 ? (c[idx.state] || "").slice(0, 2).toUpperCase() || null : null,
      product, kind: kindOf(product), gallons: Number.isFinite(gallons) && gallons > 0 ? gallons : null,
      pricePerGallon: Number.isFinite(ppg) && ppg > 0 ? ppg : Number.isFinite(gallons) && gallons > 0 ? Math.round((total / gallons) * 1000) / 1000 : null,
      totalCents: Math.round(total * 100), odometer: idx.odo >= 0 && Number.isFinite(num(c[idx.odo])) ? Math.round(num(c[idx.odo])) : null,
    });
  }
  return { rows, problems };
}

/**
 * PDF statements: each purchase line usually reads
 *   11/12/2026  Love's #520  Sulphur Springs TX  Diesel  115.400  3.699  426.86
 * Lines with a date and an amount are read; the office checks the preview.
 */
export function parseFuelPdfText(text: string): { rows: ImportRow[]; problems: string[] } {
  const rows: ImportRow[] = [];
  const problems: string[] = [];
  for (const raw of text.split(/\n/)) {
    const line = raw.replace(/\s+/g, " ").trim();
    const dm = line.match(/^(\d{1,2}\/\d{1,2}\/\d{2,4})\b/);
    if (!dm) continue;
    const date = toIsoDay(dm[1]);
    const nums = [...line.matchAll(/-?\$?\d[\d,]*\.\d{2,3}\b/g)].map((m) => m[0]);
    if (!date || nums.length === 0) continue;
    const total = num(nums[nums.length - 1]);
    const gallons = nums.length >= 3 ? num(nums[nums.length - 3]) : NaN;
    const ppg = nums.length >= 2 ? num(nums[nums.length - 2]) : NaN;
    const st = line.match(/\b([A-Z]{2})\b(?=[^A-Z]*(?:diesel|def|reefer|ulsd|fuel|oil|store|\d))/i)?.[1]?.toUpperCase() ?? null;
    const productM = line.match(/\b(diesel|ulsd|def|reefer|oil|store|merchandise|scale|wash)\b/i);
    const product = productM ? productM[1] : "Diesel";
    const card = line.match(/\b(?:x{2,}|\*{2,}|card\s*)(\d{4})\b/i)?.[1] ?? null;
    const unit = line.match(/\b(?:unit|truck|trk)\s*#?\s*([A-Z0-9-]{2,8})\b/i)?.[1] ?? null;
    const location = line.slice(dm[0].length).replace(/-?\$?\d[\d,]*\.\d{2,3}/g, "").replace(/\b(diesel|ulsd|def|reefer)\b/gi, "").replace(/\s+/g, " ").trim().slice(0, 80) || "Fuel card purchase";
    if (!Number.isFinite(total)) { problems.push(`Could not read the amount: ${line.slice(0, 60)}`); continue; }
    const kind = kindOf(product);
    const isFuel = kind !== "NON_FUEL" && Number.isFinite(gallons) && gallons > 0 && Number.isFinite(ppg) && ppg > 0 && ppg < 20;
    rows.push({ date, unit, cardLast4: card, location, state: st, product, kind, gallons: isFuel ? gallons : null, pricePerGallon: isFuel ? ppg : null, totalCents: Math.round(total * 100), odometer: null });
  }
  if (!rows.length) problems.push("No purchase lines were found. If this is a scan, import the CSV version of the statement instead.");
  return { rows, problems };
}

/** The same statement (PDF or CSV) gives the same fingerprint: card(s), first and last date, number of lines and total. */
export function statementFingerprint(rows: ImportRow[]): string {
  const dates = rows.map((r) => r.date).sort();
  const total = rows.reduce((s, r) => s + r.totalCents, 0);
  const cards = [...new Set(rows.map((r) => r.cardLast4).filter(Boolean))].sort().join("+");
  return `${cards}|${dates[0]}|${dates[dates.length - 1]}|${rows.length}|${total}`;
}
