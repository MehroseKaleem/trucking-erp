import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { canViewDoc } from "@/lib/doc-access";
import { driverScope } from "@/lib/doc-scope";
import { mergeToPdf } from "@/lib/pdf-merge";

/** One PDF of several papers: /api/documents/merge?ids=a,b,c&title=My%20DOT%20papers */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return new NextResponse("Not allowed", { status: 403 });
  const url = new URL(req.url);
  const ids = (url.searchParams.get("ids") ?? "").split(",").filter((x) => /^[a-z0-9_]{10,40}$/.test(x)).slice(0, 60);
  const title = (url.searchParams.get("title") ?? "Papers").slice(0, 80);
  const docs = await db.document.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, fileData: true, mimeType: true, entityType: true, entityId: true, category: true } });
  const scope = user.role === "DRIVER" ? await driverScope(user.driverId) : undefined;
  const allowed = ids.map((id) => docs.find((d) => d.id === id)).filter((d): d is NonNullable<typeof d> => !!d && canViewDoc(user, d, scope));
  const pdf = await mergeToPdf(allowed.map((d) => ({ title: d.name, data: d.fileData, mimeType: d.mimeType })));
  return new NextResponse(new Uint8Array(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${title.replace(/[^\w -]/g, "")}.pdf"`, "Cache-Control": "private, no-store" },
  });
}
