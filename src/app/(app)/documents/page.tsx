import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { getComplianceItems } from "@/lib/compliance";
import { DocumentsView } from "./documents-view";

export const metadata = { title: "Documents & FMCSA · Trucking ERP" };

export default async function DocumentsPage() {
  const user = await requireUser("documents:view");
  const [company, documents, drivers, trucks, trailers, compliance] = await Promise.all([
    db.company.findFirst({ select: { name: true, dotNumber: true, mcNumber: true } }),
    db.document.findMany({ omit: { fileData: true }, orderBy: [{ expiresAt: { sort: "asc", nulls: "last" } }, { name: "asc" }] }),
    db.driver.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.truck.findMany({ orderBy: { unitNumber: "asc" }, select: { id: true, unitNumber: true } }),
    db.trailer.findMany({ orderBy: { unitNumber: "asc" }, select: { id: true, unitNumber: true } }),
    getComplianceItems(),
  ]);
  const owner = (type: string, id: string | null) =>
    type === "Driver" ? drivers.find((d) => d.id === id)?.name : type === "Truck" ? `Unit ${trucks.find((t) => t.id === id)?.unitNumber}` : type === "Trailer" ? trailers.find((t) => t.id === id)?.unitNumber : "Company";

  return (
    <DocumentsView
      company={company}
      documents={documents.map((d) => ({ ...d, ownerLabel: owner(d.entityType, d.entityId) ?? "—" }))}
      compliance={compliance}
      entities={{ drivers, trucks, trailers }}
      canEdit={can(user.role, "documents:edit")}
    />
  );
}
