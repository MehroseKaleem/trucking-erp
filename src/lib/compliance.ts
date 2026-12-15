import "server-only";
import { db } from "./db";
import { daysUntil } from "./dates";

export type ComplianceItem = {
  key: string;
  area: "Company" | "Driver" | "Truck" | "Trailer";
  subject: string; // "Dave Rodriguez", "Unit 101"
  item: string; // "CDL", "DOT annual inspection"
  dueDate: Date | null; // null = missing
  days: number | null;
  href: string;
};

/** Every dated compliance obligation across the company, soonest first. */
export async function getComplianceItems(): Promise<ComplianceItem[]> {
  const [drivers, trucks, trailers, docs, pm] = await Promise.all([
    db.driver.findMany({ where: { active: true }, select: { id: true, name: true, cdlExpiry: true, medicalExpiry: true, dqMvr: true, dqDrugTest: true, dqClearinghouse: true, dqRoadTest: true, dqTaxForm: true } }),
    db.truck.findMany({ where: { status: { not: "INACTIVE" } }, select: { id: true, unitNumber: true, dotInspectionExpiry: true, registrationExpiry: true } }),
    db.trailer.findMany({ where: { status: { not: "INACTIVE" } }, select: { id: true, unitNumber: true, dotInspectionExpiry: true, registrationExpiry: true } }),
    db.document.findMany({ where: { expiresAt: { not: null } }, omit: { fileData: true } }),
    db.maintenanceRecord.findMany({
      where: { nextDueDate: { not: null } },
      orderBy: { date: "desc" },
      include: { truck: { select: { unitNumber: true, status: true } }, trailer: { select: { unitNumber: true, status: true } } },
    }),
  ]);

  const items: ComplianceItem[] = [];
  const push = (i: Omit<ComplianceItem, "days">) => items.push({ ...i, days: i.dueDate ? daysUntil(i.dueDate) : null });

  for (const d of drivers) {
    push({ key: `cdl-${d.id}`, area: "Driver", subject: d.name, item: "CDL", dueDate: d.cdlExpiry, href: "/drivers" });
    push({ key: `med-${d.id}`, area: "Driver", subject: d.name, item: "DOT medical card", dueDate: d.medicalExpiry, href: "/drivers" });
    const dq = [d.dqMvr, d.dqDrugTest, d.dqClearinghouse, d.dqRoadTest, d.dqTaxForm].filter(Boolean).length;
    if (dq < 5) push({ key: `dq-${d.id}`, area: "Driver", subject: d.name, item: `DQ file incomplete (${dq}/5)`, dueDate: null, href: "/drivers" });
  }
  for (const t of trucks) {
    push({ key: `tdot-${t.id}`, area: "Truck", subject: `Unit ${t.unitNumber}`, item: "DOT annual inspection", dueDate: t.dotInspectionExpiry, href: "/trucks" });
    push({ key: `treg-${t.id}`, area: "Truck", subject: `Unit ${t.unitNumber}`, item: "Registration", dueDate: t.registrationExpiry, href: "/trucks" });
  }
  for (const t of trailers) {
    push({ key: `rdot-${t.id}`, area: "Trailer", subject: t.unitNumber, item: "DOT annual inspection", dueDate: t.dotInspectionExpiry, href: "/trailers" });
    if (t.registrationExpiry) push({ key: `rreg-${t.id}`, area: "Trailer", subject: t.unitNumber, item: "Registration", dueDate: t.registrationExpiry, href: "/trailers" });
  }
  // Latest record per unit + service type decides the next PM due date.
  const seen = new Set<string>();
  for (const r of pm) {
    const k = `${r.truckId ?? r.trailerId}-${r.type}`;
    if (seen.has(k)) continue;
    seen.add(k);
    push({
      key: `pm-${r.id}`,
      area: r.truckId ? "Truck" : "Trailer",
      subject: r.truck ? `Unit ${r.truck.unitNumber}` : (r.trailer?.unitNumber ?? "—"),
      item: `${r.type} due`,
      dueDate: r.nextDueDate,
      href: "/maintenance",
    });
  }
  for (const d of docs) {
    push({ key: `doc-${d.id}`, area: d.entityType as ComplianceItem["area"], subject: d.entityType === "Company" ? "Company" : d.name, item: d.name, dueDate: d.expiresAt, href: "/documents" });
  }

  // Missing dates first, then soonest due.
  return items.sort((a, b) => (a.days ?? -99999) - (b.days ?? -99999));
}
