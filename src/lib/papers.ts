import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { daysUntil, fmtDay } from "./dates";

type Tx = Prisma.TransactionClient | typeof db;

export type PaperProblem = { subject: string; paper: string; expiredOn: string | null; href: string };

/** Latest document per category for one record (a newer paper replaces the older one). */
function latestByCategory<T extends { category: string; expiresAt: Date | null; createdAt: Date }>(docs: T[]): T[] {
  const m = new Map<string, T>();
  for (const d of docs) {
    const cur = m.get(d.category);
    const newer = !cur || (d.expiresAt?.getTime() ?? 0) > (cur.expiresAt?.getTime() ?? 0) || (d.expiresAt?.getTime() === cur.expiresAt?.getTime() && d.createdAt > cur.createdAt);
    if (newer) m.set(d.category, d);
  }
  return [...m.values()];
}

/** Expired papers on a driver, truck and trailer — checked when they are assigned to a load. */
export async function expiredPapers(tx: Tx, ids: { driverId?: string | null; truckId?: string | null; trailerId?: string | null }): Promise<PaperProblem[]> {
  const out: PaperProblem[] = [];
  const add = (subject: string, paper: string, d: Date | null, href: string) => {
    if (d && daysUntil(d) < 0) out.push({ subject, paper, expiredOn: fmtDay(d), href });
  };
  const [driver, truck, trailer] = await Promise.all([
    ids.driverId ? tx.driver.findUnique({ where: { id: ids.driverId }, select: { id: true, name: true, cdlExpiry: true, medicalExpiry: true } }) : null,
    ids.truckId ? tx.truck.findUnique({ where: { id: ids.truckId }, select: { id: true, unitNumber: true, dotInspectionExpiry: true, registrationExpiry: true } }) : null,
    ids.trailerId ? tx.trailer.findUnique({ where: { id: ids.trailerId }, select: { id: true, unitNumber: true, dotInspectionExpiry: true, registrationExpiry: true } }) : null,
  ]);
  if (driver) {
    add(driver.name, "CDL", driver.cdlExpiry, `/drivers?open=${driver.id}`);
    add(driver.name, "Medical card", driver.medicalExpiry, `/drivers?open=${driver.id}`);
  }
  if (truck) {
    add(`Unit ${truck.unitNumber}`, "DOT annual inspection", truck.dotInspectionExpiry, `/trucks?open=${truck.id}`);
    add(`Unit ${truck.unitNumber}`, "Registration", truck.registrationExpiry, `/trucks?open=${truck.id}`);
  }
  if (trailer) {
    add(trailer.unitNumber, "DOT annual inspection", trailer.dotInspectionExpiry, `/trailers?open=${trailer.id}`);
    add(trailer.unitNumber, "Registration", trailer.registrationExpiry, `/trailers?open=${trailer.id}`);
  }
  const entityIds = [driver?.id, truck?.id, trailer?.id].filter(Boolean) as string[];
  if (entityIds.length) {
    const docs = await tx.document.findMany({
      where: { entityId: { in: entityIds }, expiresAt: { not: null } },
      select: { entityType: true, entityId: true, category: true, name: true, expiresAt: true, createdAt: true },
    });
    // Date fields above already cover these categories.
    const covered = new Set(["CDL", "Medical Card", "Annual Inspection", "Registration"]);
    for (const id of entityIds) {
      for (const d of latestByCategory(docs.filter((x) => x.entityId === id && !covered.has(x.category)))) {
        const subject = id === driver?.id ? driver.name : id === truck?.id ? `Unit ${truck.unitNumber}` : trailer!.unitNumber;
        const href = id === driver?.id ? `/drivers?open=${id}` : id === truck?.id ? `/trucks?open=${id}` : `/trailers?open=${id}`;
        add(subject, d.name, d.expiresAt, href);
      }
    }
  }
  return out;
}

export function paperProblemText(p: PaperProblem) {
  return `${p.subject}: ${p.paper} expired ${p.expiredOn}`;
}

/** Papers every truck and trailer must carry. */
export const REQUIRED_UNIT_PAPERS = [
  { category: "Registration", label: "Registration or cab card", alt: ["IRP / Cab Card"] },
  { category: "Annual Inspection", label: "Annual inspection report" },
  { category: "Insurance", label: "Proof of insurance" },
  { category: "IFTA", label: "IFTA license copy", trucksOnly: true },
  { category: "Lease Agreement", label: "Lease copy", leasedOnly: true },
] as const;

/** Which required papers a unit is missing (no uploaded file). Company-wide insurance / IFTA papers count for every unit. */
export async function missingUnitPapers(): Promise<Map<string, string[]>> {
  const [trucks, trailers, docs, policies] = await Promise.all([
    db.truck.findMany({ where: { status: { not: "INACTIVE" } }, select: { id: true, ownership: true } }),
    db.trailer.findMany({ where: { status: { not: "INACTIVE" } }, select: { id: true, ownership: true } }),
    db.document.findMany({ where: { fileName: { not: null } }, select: { entityType: true, entityId: true, category: true } }),
    db.policyUnit.findMany({ where: { removedOn: null, policy: { active: true } }, select: { truckId: true, trailerId: true, policyId: true } }),
  ]);
  const policyDocs = new Set(docs.filter((d) => d.entityType === "InsurancePolicy").map((d) => d.entityId));
  const company = new Set(docs.filter((d) => d.entityType === "Company").map((d) => d.category));
  const has = (id: string, cats: readonly string[]) => docs.some((d) => d.entityId === id && cats.includes(d.category));
  const out = new Map<string, string[]>();
  const check = (id: string, isTruck: boolean, leased: boolean) => {
    const miss: string[] = [];
    for (const r of REQUIRED_UNIT_PAPERS) {
      if ("trucksOnly" in r && r.trucksOnly && !isTruck) continue;
      if ("leasedOnly" in r && r.leasedOnly && !leased) continue;
      const cats = [r.category, ...("alt" in r ? r.alt : [])];
      if (has(id, cats)) continue;
      if ((r.category === "Insurance" || r.category === "IFTA") && company.has(r.category)) continue;
      if (r.category === "Insurance" && policies.some((p) => (p.truckId === id || p.trailerId === id) && policyDocs.has(p.policyId))) continue;
      miss.push(r.label);
    }
    out.set(id, miss);
  };
  trucks.forEach((t) => check(t.id, true, t.ownership === "LEASED"));
  trailers.forEach((t) => check(t.id, false, t.ownership === "LEASED"));
  return out;
}

/**
 * Uploading a new paper with its new date updates the record's own expiry date
 * (CDL, medical card, inspection, registration) — which closes the expiration task.
 */
export async function syncRecordDate(tx: Tx, doc: { entityType: string; entityId: string | null; category: string; expiresAt: Date | null }) {
  if (!doc.entityId || !doc.expiresAt) return;
  const later = <T extends Date | null>(cur: T) => !cur || doc.expiresAt! > cur;
  if (doc.entityType === "Driver") {
    const d = await tx.driver.findUnique({ where: { id: doc.entityId }, select: { cdlExpiry: true, medicalExpiry: true } });
    if (!d) return;
    if (doc.category === "CDL" && later(d.cdlExpiry)) await tx.driver.update({ where: { id: doc.entityId }, data: { cdlExpiry: doc.expiresAt } });
    if (doc.category === "Medical Card" && later(d.medicalExpiry)) await tx.driver.update({ where: { id: doc.entityId }, data: { medicalExpiry: doc.expiresAt } });
  }
  if (doc.entityType === "Truck" || doc.entityType === "Trailer") {
    const field = doc.category === "Annual Inspection" ? "dotInspectionExpiry" : doc.category === "Registration" || doc.category === "IRP / Cab Card" ? "registrationExpiry" : null;
    if (!field) return;
    if (doc.entityType === "Truck") {
      const t = await tx.truck.findUnique({ where: { id: doc.entityId }, select: { dotInspectionExpiry: true, registrationExpiry: true } });
      if (t && later(t[field])) await tx.truck.update({ where: { id: doc.entityId }, data: { [field]: doc.expiresAt } });
    } else {
      const t = await tx.trailer.findUnique({ where: { id: doc.entityId }, select: { dotInspectionExpiry: true, registrationExpiry: true } });
      if (t && later(t[field])) await tx.trailer.update({ where: { id: doc.entityId }, data: { [field]: doc.expiresAt } });
    }
  }
}
