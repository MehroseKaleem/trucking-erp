import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { getComplianceItems } from "@/lib/compliance";
import { DocumentsView } from "./documents-view";
import { canEditDoc, canViewDoc } from "@/lib/doc-access";
import { ENTITY_LABEL } from "@/lib/catalog";

export const metadata = { title: "Documents & FMCSA · Trucking ERP" };

export default async function DocumentsPage() {
  const user = await requireUser("documents:view");
  const [company, documents, drivers, trucks, trailers, compliance, loads, policies] = await Promise.all([
    db.company.findFirst({ select: { name: true, dotNumber: true, mcNumber: true } }),
    db.document.findMany({ omit: { fileData: true }, orderBy: [{ expiresAt: { sort: "asc", nulls: "last" } }, { name: "asc" }] }),
    db.driver.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.truck.findMany({ orderBy: { unitNumber: "asc" }, select: { id: true, unitNumber: true } }),
    db.trailer.findMany({ orderBy: { unitNumber: "asc" }, select: { id: true, unitNumber: true } }),
    getComplianceItems(),
    db.load.findMany({ select: { id: true, loadNumber: true }, orderBy: { createdAt: "desc" }, take: 500 }),
    db.insurancePolicy.findMany({ select: { id: true, policyNumber: true, carrier: true } }),
  ]);
  const owner = (type: string, id: string | null) =>
    type === "Driver" ? drivers.find((d) => d.id === id)?.name
      : type === "Truck" ? `Unit ${trucks.find((t) => t.id === id)?.unitNumber}`
        : type === "Trailer" ? trailers.find((t) => t.id === id)?.unitNumber
          : type === "Load" ? loads.find((l) => l.id === id)?.loadNumber
            : type === "InsurancePolicy" ? (() => { const p = policies.find((x) => x.id === id); return p ? `${p.carrier} ${p.policyNumber}` : undefined; })()
              : type === "Company" ? "Company" : ENTITY_LABEL[type] ?? type;
  // Who sees papers: Dispatcher — truck & trailer papers; Accountant — insurance, IFTA, UCR, lease; Fleet & Owner — everything.
  const visible = documents.filter((d) => canViewDoc(user, d));
  const watch = user.role === "OWNER" || user.role === "FLEET" ? compliance : compliance.filter((c) => (user.role === "DISPATCHER" ? c.area === "Truck" || c.area === "Trailer" : false));

  return (
    <DocumentsView
      company={company}
      documents={visible.map((d) => ({ ...d, ownerLabel: owner(d.entityType, d.entityId) ?? "—", canEdit: canEditDoc(user, d) }))}
      compliance={watch}
      entities={{ drivers, trucks, trailers, loads, policies: policies.map((p) => ({ id: p.id, label: `${p.carrier} ${p.policyNumber}` })) }}
      canEdit={can(user.role, "documents:edit")}
    />
  );
}
