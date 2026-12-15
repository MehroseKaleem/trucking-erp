import "server-only";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { db } from "./db";
import { fmtDay } from "./dates";
import { formatMoney } from "./money";
import { LINE_KIND_LABEL } from "./pay-schedule";
import { mergeToPdf } from "./pdf-merge";

/** The pay statement as a PDF, followed by its attached papers (and other companies' statements found by trip number). */
export async function statementPdf(id: string): Promise<{ bytes: Uint8Array; fileName: string } | null> {
  const st = await db.payStatement.findUnique({
    where: { id },
    include: { driver: true, dispatcher: true, teamMember: true, lines: { orderBy: { sortOrder: "asc" }, include: { load: { select: { loadNumber: true, oldLoadNumbers: true, brokerLoadNumber: true } } } } },
  });
  if (!st) return null;
  const company = await db.company.findFirst();
  const person = st.driver ?? st.dispatcher ?? st.teamMember;

  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let page = pdf.addPage([612, 792]);
  let y = 750;
  const text = (s: string, x: number, size = 10, f = font, color = rgb(0.1, 0.1, 0.1)) => page.drawText(s.slice(0, 110), { x, y, size, font: f, color });
  const right = (s: string, xr: number, size = 10, f = font) => page.drawText(s, { x: xr - f.widthOfTextAtSize(s, size), y, size, font: f });
  text(company?.name ?? "", 40, 14, bold);
  right("PAY STATEMENT", 572, 14, bold);
  y -= 16;
  text(`${company?.address ?? ""}  ·  USDOT #${company?.dotNumber ?? ""}${company?.mcNumber ? ` · MC #${company.mcNumber}` : ""}`, 40, 9);
  right(st.number, 572, 11, bold);
  y -= 30;
  text(`Pay to: ${person?.name ?? ""}`, 40, 11, bold);
  right(`Pay date: ${fmtDay(st.payDate)}`, 572);
  y -= 14;
  text(`1099 contractor — no tax withheld`, 40, 9);
  right(`Period: ${fmtDay(st.periodStart)} – ${fmtDay(st.periodEnd)}`, 572);
  y -= 26;
  text("Line", 40, 9, bold); text("Description", 150, 9, bold); right("Amount", 572, 9, bold);
  y -= 6;
  page.drawLine({ start: { x: 40, y }, end: { x: 572, y }, thickness: 0.7 });
  y -= 14;
  for (const l of st.lines) {
    if (y < 80) { page = pdf.addPage([612, 792]); y = 750; }
    text(LINE_KIND_LABEL[l.kind] ?? l.kind, 40, 9);
    text(l.description.slice(0, 70), 150, 9);
    right(formatMoney(l.amountCents), 572, 9);
    y -= 14;
  }
  y -= 6;
  page.drawLine({ start: { x: 380, y }, end: { x: 572, y }, thickness: 1 });
  y -= 16;
  text("Net payout", 380, 11, bold);
  right(formatMoney(st.netCents), 572, 11, bold);
  y -= 30;
  text(`Status: ${st.status === "PAID" ? `Paid ${st.paidAt?.toLocaleDateString("en-US")} · ${st.paymentRef}` : st.status === "APPROVED" ? "Approved" : "Pending approval"}`, 40, 9);
  y -= 14;
  text("Fuel, tolls, insurance and truck costs are company costs and are not taken out of this pay.", 40, 8, font, rgb(0.4, 0.4, 0.4));
  if (st.finalPayment) {
    page = pdf.addPage([612, 792]);
    y = 720;
    text("NOTICE OF FINAL PAYMENT", 40, 16, bold);
    y -= 40;
    text(`To: ${person?.name ?? ""}`, 40, 11);
    y -= 24;
    text(`Statement ${st.number} for ${formatMoney(st.netCents)} is the final payment from ${company?.name ?? ""}`, 40, 11);
    y -= 16;
    text(`for all work through ${fmtDay(st.periodEnd)}.`, 40, 11);
  }
  const base = await pdf.save();

  // Attached papers, then other companies' statements matched by trip number.
  const trips = st.lines.flatMap((l) => (l.load ? [l.load.loadNumber, l.load.brokerLoadNumber, ...l.load.oldLoadNumbers] : [])).filter(Boolean) as string[];
  const docs = await db.document.findMany({
    where: {
      fileData: { not: null },
      OR: [
        { entityType: "PayStatement", entityId: st.id },
        ...(trips.length ? [{ category: "Settlement Attachment", docNumber: { in: trips } }] : []),
      ],
    },
    orderBy: { createdAt: "asc" },
  });
  const seen = new Set<string>();
  const extra = docs.filter((d) => !seen.has(d.id) && seen.add(d.id));
  const bytes = extra.length
    ? await mergeToPdf([{ title: st.number, data: base, mimeType: "application/pdf" }, ...extra.map((d) => ({ title: d.name, data: d.fileData, mimeType: d.mimeType }))])
    : base;
  return { bytes, fileName: `${st.number}.pdf` };
}
