import { headers } from "next/headers";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { HiringView } from "./hiring-view";

export const metadata = { title: "Hiring · Trucking ERP" };

export default async function HiringPage() {
  await requireUser("hiring:manage");
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const [apps, links, forms, docs, subs] = await Promise.all([
    db.driverApplication.findMany({ orderBy: { createdAt: "desc" } }),
    db.applicationLink.findMany({ orderBy: { createdAt: "desc" }, take: 20 }),
    db.hiringForm.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, fields: true, fileName: true, active: true } }),
    db.document.findMany({ where: { entityType: "Application" }, select: { id: true, name: true, entityId: true, mimeType: true } }),
    db.hiringSubmission.findMany({ select: { applicationId: true, formId: true, signatureName: true, signedAt: true } }),
  ]);
  return <HiringView origin={origin} apps={apps} links={links} forms={forms.map((f) => ({ ...f, fields: f.fields as never }))} docs={docs} subs={subs} />;
}
