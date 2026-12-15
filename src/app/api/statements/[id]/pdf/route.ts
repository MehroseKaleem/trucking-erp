import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { statementPdf } from "@/lib/statement-pdf";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new NextResponse("Not allowed", { status: 403 });
  const { id } = await params;
  const st = await db.payStatement.findUnique({ where: { id }, select: { driverId: true, dispatcherId: true } });
  if (!st) return new NextResponse("Not found", { status: 404 });
  const mine = (user.driverId && st.driverId === user.driverId) || (user.dispatcherId && st.dispatcherId === user.dispatcherId);
  if (!can(user.role, "settlements:view") && !mine) return new NextResponse("Not allowed", { status: 403 });
  const out = await statementPdf(id);
  if (!out) return new NextResponse("Not found", { status: 404 });
  const download = new URL(req.url).searchParams.get("download") === "1";
  return new NextResponse(new Uint8Array(out.bytes), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${out.fileName}"`, "Cache-Control": "private, no-store" },
  });
}
