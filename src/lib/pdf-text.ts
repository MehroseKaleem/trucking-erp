import "server-only";

/** Plain text of a PDF (all pages), read on our own server — nothing is sent to an outside service. */
export async function pdfText(data: Uint8Array): Promise<string> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(data));
  const { text } = await extractText(pdf, { mergePages: true });
  return Array.isArray(text) ? text.join("\n") : text;
}

const STATES = "AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY";

export type RateConGuess = {
  loadNumber?: string; brokerName?: string; rate?: string; weight?: string;
  pickup?: { city?: string; state?: string; date?: string }; delivery?: { city?: string; state?: string; date?: string };
  found: string[];
};

function toIsoDate(s: string): string | undefined {
  const m = s.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (!m) return undefined;
  const y = m[3].length === 2 ? `20${m[3]}` : m[3];
  return `${y}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
}

/** Best-effort reading of a broker rate confirmation. The office always checks the result. */
export function guessRateCon(text: string): RateConGuess {
  const t = text.replace(/\r/g, "").replace(/[ \t]+/g, " ");
  const g: RateConGuess = { found: [] };
  const num = t.match(/(?:load|order|pro|confirmation|shipment|trip|reference)\s*(?:#|no\.?|number|id)?\s*[:#]?\s*([A-Z0-9][A-Z0-9-]{3,20})/i);
  if (num) { g.loadNumber = num[1]; g.found.push("load number"); }
  const rate = t.match(/(?:total\s*(?:carrier\s*)?(?:pay|rate|amount)|line\s*haul|flat\s*rate|agreed\s*rate|total)\s*[:$]*\s*\$?\s*([\d,]+\.\d{2})/i) ?? t.match(/\$\s*([\d,]{3,}\.\d{2})/);
  if (rate) { g.rate = rate[1].replace(/,/g, ""); g.found.push("rate"); }
  const wt = t.match(/([\d,]{3,6})\s*(?:lbs|lb|pounds)/i);
  if (wt) { g.weight = wt[1].replace(/,/g, ""); g.found.push("weight"); }
  const broker = t.match(/(C\.?\s?H\.?\s?Robinson|Total Quality Logistics|TQL|Landstar|Echo Global|Coyote|J\.?B\.? Hunt|XPO|RXO|Uber Freight|Arrive|Schneider|Werner|Mode|GlobalTranz|Allen Lund|Nolan)/i);
  if (broker) { g.brokerName = broker[1]; g.found.push("broker"); }
  // City, ST pairs in order: the first is the pickup, the last is the delivery.
  const places = [...t.matchAll(new RegExp(`([A-Z][A-Za-z.' ]{2,24}),\\s*(${STATES})\\b`, "g"))].map((m) => ({ city: m[1].trim().replace(/^.*\s{2,}/, ""), state: m[2] }));
  const dates = [...t.matchAll(/\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\b/g)].map((m) => toIsoDate(m[1])).filter(Boolean) as string[];
  if (places.length) {
    g.pickup = { ...places[0], date: dates[0] };
    g.delivery = { ...places[places.length - 1], date: dates.length > 1 ? dates[dates.length - 1] : undefined };
    g.found.push("cities");
    if (dates.length) g.found.push("dates");
  }
  return g;
}
