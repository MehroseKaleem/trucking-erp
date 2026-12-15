import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";

/** The blank hiring form PDF, for marking where fields go. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "hiring:manage")) return new NextResponse("Not allowed", { status: 403 });
  const { id } = await params;
  const f = await db.hiringForm.findUnique({ where: { id }, select: { fileData: true } });
  if (!f) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(new Uint8Array(f.fileData), { headers: { "Content-Type": "application/pdf", "Cache-Control": "private, no-store" } });
}
