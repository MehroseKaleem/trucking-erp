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
  const [drivers, trucks, trailers, docs, pm, dqItems] = await Promise.all([
    db.driver.findMany({ where: { active: true }, select: { id: true, name: true, cdlExpiry: true, medicalExpiry: true, dqMvr: true, dqDrugTest: true, dqClearinghouse: true, dqRoadTest: true, dqTaxForm: true } }),
    db.truck.findMany({ where: { status: { not: "INACTIVE" } }, select: { id: true, unitNumber: true, dotInspectionExpiry: true, registrationExpiry: true } }),
    db.trailer.findMany({ where: { status: { not: "INACTIVE" } }, select: { id: true, unitNumber: true, dotInspectionExpiry: true, registrationExpiry: true } }),
    db.document.findMany({ omit: { fileData: true } }),
    db.maintenanceRecord.findMany({
      where: { nextDueDate: { not: null } },
      orderBy: { date: "desc" },
      include: { truck: { select: { unitNumber: true, status: true } }, trailer: { select: { unitNumber: true, status: true } } },
    }),
    db.listItem.findMany({ where: { kind: "DQ_ITEM", active: true } }),
  ]);
  const { DQ_CATEGORY } = await import("./tasks");
  const dqCats = dqItems.map((i) => DQ_CATEGORY[i.code] ?? i.label);
  const dqDocs = docs.filter((x) => x.entityType === "Driver" && x.fileName);

  const items: ComplianceItem[] = [];
  const push = (i: Omit<ComplianceItem, "days">) => items.push({ ...i, days: i.dueDate ? daysUntil(i.dueDate) : null });

  for (const d of drivers) {
    push({ key: `cdl-${d.id}`, area: "Driver", subject: d.name, item: "CDL", dueDate: d.cdlExpiry, href: `/drivers?open=${d.id}` });
    push({ key: `med-${d.id}`, area: "Driver", subject: d.name, item: "DOT medical card", dueDate: d.medicalExpiry, href: `/drivers?open=${d.id}` });
    // DQ file: each item needs an uploaded paper (see Tasks). Counted from the papers on file.
    const have = dqCats.filter((c) => dqDocs.some((x) => x.entityId === d.id && x.category === c)).length;
    if (have < dqCats.length) push({ key: `dq-${d.id}`, area: "Driver", subject: d.name, item: `DQ file incomplete (${have}/${dqCats.length})`, dueDate: null, href: `/drivers?open=${d.id}` });
  }
  for (const t of trucks) {
    push({ key: `tdot-${t.id}`, area: "Truck", subject: `Unit ${t.unitNumber}`, item: "DOT annual inspection", dueDate: t.dotInspectionExpiry, href: `/trucks?open=${t.id}` });
    push({ key: `treg-${t.id}`, area: "Truck", subject: `Unit ${t.unitNumber}`, item: "Registration", dueDate: t.registrationExpiry, href: `/trucks?open=${t.id}` });
  }
  for (const t of trailers) {
    push({ key: `rdot-${t.id}`, area: "Trailer", subject: t.unitNumber, item: "DOT annual inspection", dueDate: t.dotInspectionExpiry, href: `/trailers?open=${t.id}` });
    if (t.registrationExpiry) push({ key: `rreg-${t.id}`, area: "Trailer", subject: t.unitNumber, item: "Registration", dueDate: t.registrationExpiry, href: `/trailers?open=${t.id}` });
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
      href: `/maintenance?open=${r.id}`,
    });
  }
  for (const d of docs) {
    if (!d.expiresAt || ["Load", "PayStatement"].includes(d.entityType)) continue;
    const href = d.entityType === "Driver" ? `/drivers?open=${d.entityId}` : d.entityType === "Truck" ? `/trucks?open=${d.entityId}` : d.entityType === "Trailer" ? `/trailers?open=${d.entityId}` : d.entityType === "InsurancePolicy" ? `/insurance?open=${d.entityId}` : `/documents?open=${d.id}`;
    push({ key: `doc-${d.id}`, area: (["Company", "Driver", "Truck", "Trailer"].includes(d.entityType) ? d.entityType : "Company") as ComplianceItem["area"], subject: d.entityType === "Company" ? "Company" : d.name, item: d.name, dueDate: d.expiresAt, href });
  }

  // Missing dates first, then soonest due.
  return items.sort((a, b) => (a.days ?? -99999) - (b.days ?? -99999));
}
