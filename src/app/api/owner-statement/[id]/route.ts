import { NextResponse } from "next/server";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { getCurrentUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import { addDaysStr, weekStartOf } from "@/lib/pay-schedule";
import { getOwnerStatement } from "@/lib/reports";
import { mergeToPdf } from "@/lib/pdf-merge";

/** Weekly owner statement as one PDF: the statement page, then the rate cons of every load on it. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "owners:view")) return new NextResponse("Not allowed", { status: 403 });
  const { id } = await params;
  const owner = await db.owner.findUnique({ where: { id } });
  if (!owner) return new NextResponse("Not found", { status: 404 });
  const w = new URL(req.url).searchParams.get("week") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(w)) return new NextResponse("Pick a week", { status: 400 });
  const from = weekStartOf(w);
  const to = addDaysStr(from, 6);
  const st = await getOwnerStatement(id, { from, to });
  const loads = st.lines.filter((l) => l.row === "Load revenue");

  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const page = pdf.addPage([612, 792]);
  let y = 740;
  page.drawText(`Weekly owner statement — ${owner.name}`, { x: 40, y, size: 14, font: bold });
  y -= 18;
  page.drawText(`Week ${from} to ${to}`, { x: 40, y, size: 10, font });
  y -= 30;
  for (const l of loads) {
    page.drawText(`${l.date}  ${l.unit}  ${l.note}`.slice(0, 70), { x: 40, y, size: 9, font });
    page.drawText(`${formatMoney(l.total)} × ${l.pct}% = ${formatMoney(l.share)}`, { x: 360, y, size: 9, font });
    y -= 14;
    if (y < 60) break;
  }
  y -= 10;
  page.drawText(`Your revenue share ${formatMoney(st.revenue)} · costs ${formatMoney(st.costs)} · profit ${formatMoney(st.net)}`, { x: 40, y, size: 10, font: bold });
  const head = await pdf.save();

  const loadIds = [...new Set(loads.map((l) => l.loadId).filter(Boolean))] as string[];
  const rcs = await db.document.findMany({ where: { entityType: "Load", entityId: { in: loadIds }, category: "Rate Confirmation", fileData: { not: null } }, orderBy: { createdAt: "asc" } });
  const bytes = await mergeToPdf([{ title: "Statement", data: head, mimeType: "application/pdf" }, ...rcs.map((d) => ({ title: d.name, data: d.fileData, mimeType: d.mimeType }))]);
  return new NextResponse(new Uint8Array(bytes), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="owner-statement-${from}.pdf"`, "Cache-Control": "private, no-store" } });
}
