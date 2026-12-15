"use server";

import { db } from "@/lib/db";
import { AuthError, getCurrentUser } from "@/lib/auth";
import { canEditDoc, canViewDoc } from "@/lib/doc-access";
import { driverScope } from "@/lib/doc-scope";

export type PaperRow = {
  id: string; name: string; category: string; expiresAt: string | null; fileName: string | null; mimeType: string | null;
  docNumber: string | null; notes: string | null; createdAt: string; entityType: string; entityId: string | null; canEdit: boolean;
};

/** Papers on one record (or, with entityId null and entityType Company, the company papers) that this person may see. */
export async function listPapers(entityType: string, entityId: string | null): Promise<{ rows: PaperRow[]; canUpload: boolean }> {
  const user = await getCurrentUser();
  if (!user) throw new AuthError("You are signed out.");
  const scope = user.role === "DRIVER" ? await driverScope(user.driverId) : undefined;
  const docs = await db.document.findMany({
    where: { entityType, entityId: entityType === "Company" ? null : entityId },
    orderBy: [{ category: "asc" }, { createdAt: "desc" }],
    omit: { fileData: true },
  });
  // Insurance policies covering this unit show their papers here too.
  let policyDocs: typeof docs = [];
  if ((entityType === "Truck" || entityType === "Trailer") && entityId) {
    const units = await db.policyUnit.findMany({ where: entityType === "Truck" ? { truckId: entityId, removedOn: null } : { trailerId: entityId, removedOn: null }, select: { policyId: true } });
    if (units.length) policyDocs = await db.document.findMany({ where: { entityType: "InsurancePolicy", entityId: { in: units.map((u) => u.policyId) } }, omit: { fileData: true } });
  }
  const rows = [...docs, ...policyDocs]
    .filter((d) => canViewDoc(user, d, scope))
    .map((d) => ({
      id: d.id, name: d.name, category: d.category, expiresAt: d.expiresAt ? d.expiresAt.toISOString().slice(0, 10) : null, fileName: d.fileName, mimeType: d.mimeType,
      docNumber: d.docNumber, notes: d.notes, createdAt: d.createdAt.toISOString(), entityType: d.entityType, entityId: d.entityId,
      canEdit: d.entityType === entityType && canEditDoc(user, d, scope),
    }));
  return { rows, canUpload: canEditDoc(user, { entityType, entityId, category: "Other" }, scope) };
}

/** Search saved papers by name, category or number (e.g. "Find a rate con"). */
export async function searchPapers(q: string, category?: string): Promise<PaperRow[]> {
  const user = await getCurrentUser();
  if (!user) throw new AuthError("You are signed out.");
  const scope = user.role === "DRIVER" ? await driverScope(user.driverId) : undefined;
  const term = q.trim();
  const docs = await db.document.findMany({
    where: {
      ...(category ? { category } : {}),
      ...(term ? { OR: [{ name: { contains: term, mode: "insensitive" } }, { docNumber: { contains: term, mode: "insensitive" } }, { fileName: { contains: term, mode: "insensitive" } }, { notes: { contains: term, mode: "insensitive" } }] } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 60,
    omit: { fileData: true },
  });
  // Also match rate cons by the load number they belong to.
  let loadDocs: typeof docs = [];
  if (term) {
    const loads = await db.load.findMany({ where: { OR: [{ loadNumber: { contains: term, mode: "insensitive" } }, { oldLoadNumbers: { has: term } }, { brokerLoadNumber: { contains: term, mode: "insensitive" } }, { rateConNumber: { contains: term, mode: "insensitive" } }] }, select: { id: true }, take: 20 });
    if (loads.length) loadDocs = await db.document.findMany({ where: { entityType: "Load", entityId: { in: loads.map((l) => l.id) }, ...(category ? { category } : {}) }, omit: { fileData: true } });
  }
  const seen = new Set<string>();
  return [...loadDocs, ...docs]
    .filter((d) => !seen.has(d.id) && seen.add(d.id) && canViewDoc(user, d, scope))
    .map((d) => ({
      id: d.id, name: d.name, category: d.category, expiresAt: d.expiresAt ? d.expiresAt.toISOString().slice(0, 10) : null, fileName: d.fileName, mimeType: d.mimeType,
      docNumber: d.docNumber, notes: d.notes, createdAt: d.createdAt.toISOString(), entityType: d.entityType, entityId: d.entityId, canEdit: canEditDoc(user, d, scope),
    }));
}
