import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getChecks } from "@/lib/checks";
import { ChecksView } from "./checks-view";

export const metadata = { title: "Needs Checking · Trucking ERP" };

export default async function ChecksPage() {
  await requireUser("checks:view");
  const [items, resolved, papers] = await Promise.all([
    getChecks(),
    db.checkResolution.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
    db.document.findMany({ where: { fileName: { not: null }, category: { in: ["Rate Confirmation", "BOL", "POD", "Fuel Statement", "Factoring Statement", "Broker Payment", "Settlement Attachment"] } }, orderBy: { createdAt: "desc" }, take: 100, select: { id: true, name: true, category: true, entityType: true, entityId: true } }),
  ]);
  return <ChecksView items={items} resolved={resolved} papers={papers} />;
}
