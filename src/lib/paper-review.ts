import "server-only";
import { db } from "./db";
import { fmtDay } from "./dates";
import { formatMoney } from "./money";
import { loadTotalCents } from "./pay";
import { guessRateCon, pdfText } from "./pdf-text";
import { parseFuelCsv, parseFuelPdfText } from "./fuel-import";

// Split screen: the paper on one side, what is saved in the system on the other.
// Each field shows both values; matching fields are green, different fields are red.

export type ReviewField = { field: string; label: string; system: string; paper: string; money?: boolean; canUse: boolean };
export type ReviewLine = { key: string; paper: string | null; system: string | null; paperCents: number | null; systemCents: number | null; systemId: string | null; status: "match" | "differs" | "paper-only" | "system-only"; addable?: { date: string; totalCents: number; location: string; cardLast4: string | null; gallons: number | null; ppg: number | null; unit: string | null } };
export type Review = {
  recordType: string; recordId: string; title: string; href: string;
  documents: { id: string; name: string; mimeType: string | null }[]; documentId: string | null;
  fields: ReviewField[]; lines: ReviewLine[] | null;
  checked: { by: string | null; at: string | null; fields: { field: string; decision: string; note?: string }[] } | null;
};

const money = (c: number | null | undefined) => (c == null ? "" : (c / 100).toFixed(2));

async function textOf(docId: string | null): Promise<{ text: string; mime: string | null; raw: Buffer | null } | null> {
  if (!docId) return null;
  const d = await db.document.findUnique({ where: { id: docId }, select: { fileData: true, mimeType: true } });
  if (!d?.fileData) return null;
  const buf = Buffer.from(d.fileData);
  if (d.mimeType === "application/pdf") return { text: await pdfText(buf).catch(() => ""), mime: d.mimeType, raw: buf };
  if (d.mimeType?.startsWith("text/")) return { text: buf.toString("utf8"), mime: d.mimeType, raw: buf };
  return { text: "", mime: d.mimeType, raw: buf };
}

export async function buildReview(recordType: string, recordId: string, documentId?: string | null): Promise<Review | null> {
  let review: Omit<Review, "checked" | "documentId"> & { documentId?: string | null };
  const docsFor = async (entityType: string, id: string, cats?: string[]) =>
    db.document.findMany({ where: { entityType, entityId: id, fileName: { not: null }, ...(cats ? { category: { in: cats } } : {}) }, orderBy: { createdAt: "desc" }, select: { id: true, name: true, mimeType: true } });

  if (recordType === "Load") {
    const l = await db.load.findUnique({ where: { id: recordId }, include: { stops: { orderBy: { sequence: "asc" } }, customer: { select: { name: true } } } });
    if (!l) return null;
    const documents = await docsFor("Load", l.id);
    const docId = documentId ?? documents.find((d) => d.name.toLowerCase().includes("rate"))?.id ?? documents[0]?.id ?? null;
    const t = await textOf(docId);
    const g = t?.text ? guessRateCon(t.text) : null;
    review = {
      recordType, recordId, title: `${l.loadNumber} · ${l.customer.name}`, href: `/loads?open=${l.id}`, documents, documentId: docId,
      fields: [
        { field: "rate", label: "Load amount (rate + extras)", system: money(loadTotalCents(l)), paper: l.rateConAmountCents != null ? money(l.rateConAmountCents) : g?.rate ?? "", money: true, canUse: true },
        { field: "rateConNumber", label: "Rate con #", system: l.rateConNumber ?? "", paper: g?.loadNumber ?? "", canUse: true },
        { field: "brokerLoadNumber", label: "Broker reference #", system: l.brokerLoadNumber ?? "", paper: g?.loadNumber ?? "", canUse: true },
        { field: "weightLbs", label: "Weight (lbs)", system: String(l.weightLbs), paper: g?.weight ?? "", canUse: true },
        { field: "pickupCity", label: "Pickup", system: `${l.stops[0]?.city}, ${l.stops[0]?.state}`, paper: g?.pickup?.city ? `${g.pickup.city}, ${g.pickup.state}` : "", canUse: false },
        { field: "deliveryCity", label: "Delivery", system: `${l.stops.at(-1)?.city}, ${l.stops.at(-1)?.state}`, paper: g?.delivery?.city ? `${g.delivery.city}, ${g.delivery.state}` : "", canUse: false },
        { field: "pickupDate", label: "Pickup date", system: l.stops[0]?.appointmentAt ? l.stops[0].appointmentAt.toISOString().slice(0, 10) : "", paper: g?.pickup?.date ?? "", canUse: false },
      ],
      lines: null,
    };
  } else if (recordType === "Invoice") {
    const i = await db.invoice.findUnique({ where: { id: recordId }, include: { payments: true, load: { select: { id: true, loadNumber: true } }, customer: { select: { name: true } } } });
    if (!i) return null;
    const documents = [...(await docsFor("Load", i.load.id)), ...(await db.document.findMany({ where: { category: { in: ["Broker Payment", "Factoring Statement"] }, fileName: { not: null }, OR: [{ docNumber: i.number }, { name: { contains: i.number } }] }, select: { id: true, name: true, mimeType: true } }))];
    const paid = i.payments.reduce((s, p) => s + p.amountCents, 0);
    review = {
      recordType, recordId, title: `${i.number} · ${i.customer.name}`, href: `/accounting?open=${i.id}`, documents, documentId: documentId ?? documents[0]?.id ?? null,
      fields: [
        { field: "amount", label: "Invoice amount", system: money(i.amountCents), paper: "", money: true, canUse: false },
        { field: "paid", label: "Paid by broker / factor", system: money(paid), paper: "", money: true, canUse: false },
        { field: "factorFee", label: "Factoring fee", system: money(i.factorFeeCents), paper: "", money: true, canUse: false },
        { field: "reference", label: "Check / reference #", system: i.payments.map((p) => p.reference).filter(Boolean).join(", "), paper: "", canUse: false },
      ],
      lines: null,
    };
  } else if (recordType === "FuelImport" || recordType === "FuelStatement") {
    // A fuel card statement: every line on the paper is matched to a fuel purchase in the system.
    const imp = recordType === "FuelImport" ? await db.fuelImport.findUnique({ where: { id: recordId } }) : null;
    const docId = documentId ?? imp?.documentId ?? (recordType === "FuelStatement" ? recordId : null);
    const doc = docId ? await db.document.findUnique({ where: { id: docId }, select: { id: true, name: true, mimeType: true } }) : null;
    const t = await textOf(docId);
    const parsed = t ? (t.mime === "application/pdf" ? parseFuelPdfText(t.text) : parseFuelCsv(t.text)) : { rows: [] };
    const dates = parsed.rows.map((r) => r.date).sort();
    const from = imp?.periodStart ?? (dates[0] ? new Date(`${dates[0]}T00:00:00Z`) : null);
    const to = imp?.periodEnd ?? (dates.length ? new Date(`${dates[dates.length - 1]}T00:00:00Z`) : null);
    const sys = from && to ? await db.fuelPurchase.findMany({ where: { date: { gte: from, lte: to } }, include: { truck: { select: { unitNumber: true } }, trailer: { select: { unitNumber: true } } }, orderBy: { date: "asc" } }) : [];
    const used = new Set<string>();
    const lines: ReviewLine[] = [];
    parsed.rows.forEach((r, i) => {
      const cands = sys.filter((s) => !used.has(s.id) && s.date.toISOString().slice(0, 10) === r.date && (!r.cardLast4 || !s.cardLast4 || s.cardLast4 === r.cardLast4));
      const exact = cands.find((s) => s.totalCents === r.totalCents);
      const near = exact ?? cands.sort((a, b) => Math.abs(a.totalCents - r.totalCents) - Math.abs(b.totalCents - r.totalCents))[0];
      const paperText = `${r.date} · ${r.location}${r.cardLast4 ? ` ••${r.cardLast4}` : ""} · ${formatMoney(r.totalCents)}`;
      if (near && (exact || Math.abs(near.totalCents - r.totalCents) <= Math.max(5000, r.totalCents * 0.2))) {
        used.add(near.id);
        lines.push({ key: `p${i}`, paper: paperText, system: `${fmtDay(near.date)} · ${near.truck ? `Unit ${near.truck.unitNumber}` : near.trailer?.unitNumber} · ${near.location} · ${formatMoney(near.totalCents)}`, paperCents: r.totalCents, systemCents: near.totalCents, systemId: near.id, status: near.totalCents === r.totalCents ? "match" : "differs" });
      } else {
        lines.push({ key: `p${i}`, paper: paperText, system: null, paperCents: r.totalCents, systemCents: null, systemId: null, status: "paper-only", addable: { date: r.date, totalCents: r.totalCents, location: r.location, cardLast4: r.cardLast4, gallons: r.gallons, ppg: r.pricePerGallon, unit: r.unit } });
      }
    });
    for (const s of sys.filter((x) => !used.has(x.id) && (!imp || x.importId === imp.id || x.importId == null))) {
      lines.push({ key: `s${s.id}`, paper: null, system: `${fmtDay(s.date)} · ${s.truck ? `Unit ${s.truck.unitNumber}` : s.trailer?.unitNumber} · ${s.location} · ${formatMoney(s.totalCents)}`, paperCents: null, systemCents: s.totalCents, systemId: s.id, status: "system-only" });
    }
    review = {
      recordType, recordId, title: doc?.name ?? `Fuel statement ${imp?.fileName ?? ""}`, href: "/fuel", documents: doc ? [doc] : [], documentId: docId,
      fields: [
        { field: "total", label: "Statement total", system: money(sys.filter((s) => used.has(s.id)).reduce((a, s) => a + s.totalCents, 0)), paper: money(parsed.rows.reduce((a, r) => a + r.totalCents, 0)), money: true, canUse: false },
        { field: "count", label: "Purchases", system: String(used.size), paper: String(parsed.rows.length), canUse: false },
      ],
      lines,
    };
  } else if (recordType === "PayStatement") {
    const st = await db.payStatement.findUnique({ where: { id: recordId }, include: { lines: { orderBy: { sortOrder: "asc" }, include: { load: { select: { loadNumber: true, rateCents: true, extrasCents: true } } } }, driver: { select: { name: true } }, dispatcher: { select: { name: true } }, teamMember: { select: { name: true } } } });
    if (!st) return null;
    const documents = await docsFor("PayStatement", st.id);
    review = {
      recordType, recordId, title: `${st.number} · ${st.driver?.name ?? st.dispatcher?.name ?? st.teamMember?.name}`, href: `/settlements?open=${st.id}`, documents, documentId: documentId ?? documents[0]?.id ?? null,
      fields: [{ field: "net", label: "Net pay", system: money(st.netCents), paper: "", money: true, canUse: false }],
      lines: st.lines.map((l) => {
        const pct = l.rateText?.endsWith("%") ? Number(l.rateText.replace("%", "")) : null;
        const expected = pct != null && l.load ? Math.round((loadTotalCents(l.load) * pct) / 100) : null;
        return {
          key: l.id, paper: expected != null ? `${l.load!.loadNumber}: ${formatMoney(loadTotalCents(l.load!))} × ${pct}% = ${formatMoney(expected)}` : l.description,
          system: `${l.description} · ${formatMoney(l.amountCents)}`, paperCents: expected, systemCents: l.amountCents, systemId: l.id,
          status: expected == null || Math.abs(expected - l.amountCents) <= 1 ? "match" : "differs",
        };
      }),
    };
  } else return null;

  const pc = await db.paperCheck.findFirst({ where: { recordType, recordId }, orderBy: { updatedAt: "desc" } });
  return {
    ...review, documentId: review.documentId ?? null,
    checked: pc ? { by: pc.checkedByName, at: pc.checkedAt?.toISOString() ?? null, fields: (pc.fields as { field: string; decision: string; note?: string }[]) ?? [] } : null,
  };
}
