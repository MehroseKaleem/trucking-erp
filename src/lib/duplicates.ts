import "server-only";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { audit } from "./audit";
import type { CurrentUser } from "./auth";
import { db } from "./db";

type Tx = Prisma.TransactionClient | typeof db;

/** The record that is already saved, shown to the person with "Open it" / "Save anyway". */
export type DuplicateHit = { message: string; href?: string; entityType: string; entityId: string };

/** Thrown when the same thing is already saved and no "Save anyway" reason was given. */
export class DuplicateFound extends Error {
  constructor(public hit: DuplicateHit) {
    super(hit.message);
  }
}

/** Every form that can catch a duplicate accepts this optional field (the "Save anyway" reason). */
export const duplicateReason = z.string().trim().max(300).optional();

/**
 * Stop a duplicate unless the person chose "Save anyway" with a reason.
 * Returns the reason when it was overridden, so the caller can audit it after saving.
 */
export function guardDuplicate(hit: DuplicateHit | null | undefined, reason: string | null | undefined): string | null {
  if (!hit) return null;
  const r = reason?.trim();
  if (!r || r.length < 3) throw new DuplicateFound(hit);
  return r;
}

/** Keep the "Save anyway" reason in the Audit Log. */
export async function auditOverride(tx: Tx, user: CurrentUser, reason: string | null, saved: { entityType: string; entityId: string; label: string }, hit?: DuplicateHit | null) {
  if (!reason) return;
  await audit(tx, {
    userId: user.id, action: "DUPLICATE_SAVED", entityType: saved.entityType, entityId: saved.entityId,
    summary: `Saved anyway (possible duplicate of ${hit?.message ?? "an existing record"}): ${reason}`,
    details: { reason, existing: hit ? { entityType: hit.entityType, entityId: hit.entityId } : null },
  });
}

/** Days between two @db.Date values. */
export function daysApart(a: Date, b: Date) {
  return Math.abs(Math.round((a.getTime() - b.getTime()) / 86400000));
}
