import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { canViewDoc } from "@/lib/doc-access";
import { driverScope } from "@/lib/doc-scope";

/** Serve an uploaded paper to signed-in users allowed to see it (see doc-access.ts). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new NextResponse("Not allowed", { status: 403 });
  const { id } = await params;
  if (!/^[a-z0-9]{20,40}$/.test(id)) return new NextResponse("Not found", { status: 404 });
  const doc = await db.document.findUnique({ where: { id }, select: { fileData: true, fileName: true, mimeType: true, entityType: true, entityId: true, category: true } });
  if (!doc?.fileData) return new NextResponse("Not found", { status: 404 });
  const scope = user.role === "DRIVER" ? await driverScope(user.driverId) : undefined;
  if (!canViewDoc(user, doc, scope)) return new NextResponse("Not allowed", { status: 403 });
  return new NextResponse(new Uint8Array(doc.fileData), {
    headers: {
      "Content-Type": doc.mimeType ?? "application/octet-stream",
      "Content-Disposition": `inline; filename="${(doc.fileName ?? "document").replace(/"/g, "")}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
