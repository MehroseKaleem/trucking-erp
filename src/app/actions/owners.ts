"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission } from "@/lib/auth";
import { fromDateInput } from "@/lib/dates";
import { shareWarning } from "@/lib/owners";
import { type ActionResult, RuleError, dateStr, fail, invalid, optText, reqText, revalidateAll } from "@/lib/action-utils";

const ownerSchema = z.object({
  name: reqText("Owner name"),
  email: z.string().trim().optional().refine((v) => !v || z.email().safeParse(v).success, "Invalid email").transform((v) => v || null),
  phone: optText,
  address: optText,
  taxId: optText,
  notes: optText,
  active: z.boolean().default(true),
});
export type OwnerInput = z.input<typeof ownerSchema>;

export async function saveOwner(id: string | null, input: OwnerInput): Promise<ActionResult> {
  try {
    const user = await assertPermission("owners:edit");
    const parsed = ownerSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    await db.$transaction(async (tx) => {
      const row = id ? await tx.owner.update({ where: { id }, data: v }) : await tx.owner.create({ data: v });
      await audit(tx, { userId: user.id, action: id ? "OWNER_UPDATED" : "OWNER_CREATED", entityType: "Owner", entityId: row.id, summary: `Owner ${v.name} ${id ? "updated" : "added"}` });
    });
    revalidateAll();
    return { ok: true, message: id ? "Owner updated." : "Owner added." };
  } catch (e) {
    return fail(e);
  }
}

const shareSchema = z.object({
  scope: z.enum(["TRUCK", "TRAILER", "COMPANY"]),
  unitId: z.string().optional(),
  from: dateStr("Start date"),
  shares: z.array(
    z.object({
      ownerId: z.string().min(1, "Choose the owner"),
      pct: z.string().trim().refine((v) => Number(v) > 0 && Number(v) <= 100, "1–100%"),
      category: z.string().trim().optional(),
    }),
  ),
});
export type ShareInput = z.input<typeof shareSchema>;

/**
 * Set who owns a truck, trailer or the company from a date. Earlier shares end that day, so
 * earlier months keep the old percentages (ownership history). Owners are optional; not adding up
 * to 100% is a warning, never a block.
 */
export async function saveShares(input: ShareInput): Promise<ActionResult<{ warning: string | null }>> {
  try {
    const user = await assertPermission("owners:edit");
    const parsed = shareSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    if (v.scope !== "COMPANY" && !v.unitId) throw new RuleError("Choose the unit.");
    const from = fromDateInput(v.from);
    const where = v.scope === "TRUCK" ? { scope: "TRUCK", truckId: v.unitId } : v.scope === "TRAILER" ? { scope: "TRAILER", trailerId: v.unitId } : { scope: "COMPANY" };
    // Warn per cost type (default shares and each category separately).
    const groups = new Map<string, number[]>();
    for (const s of v.shares) groups.set(s.category || "", [...(groups.get(s.category || "") ?? []), Math.round(Number(s.pct) * 100)]);
    const warning = [...groups.entries()].map(([cat, list]) => {
      const w = shareWarning(list);
      return w ? (cat ? `${cat}: ${w}` : w) : null;
    }).filter(Boolean).join(" ") || null;

    await db.$transaction(async (tx) => {
      // Shares starting on/after this date are replaced; shares running across it end on it.
      await tx.ownerShare.deleteMany({ where: { ...where, effectiveFrom: { gte: from } } });
      await tx.ownerShare.updateMany({ where: { ...where, effectiveFrom: { lt: from }, OR: [{ effectiveTo: null }, { effectiveTo: { gt: from } }] }, data: { effectiveTo: from } });
      if (v.shares.length) {
        await tx.ownerShare.createMany({
          data: v.shares.map((s) => ({
            scope: v.scope,
            truckId: v.scope === "TRUCK" ? v.unitId : null,
            trailerId: v.scope === "TRAILER" ? v.unitId : null,
            ownerId: s.ownerId,
            bps: Math.round(Number(s.pct) * 100),
            category: s.category || null,
            effectiveFrom: from,
          })),
        });
      }
      await audit(tx, {
        userId: user.id, action: "OWNERSHIP_UPDATED", entityType: v.scope === "COMPANY" ? "Company" : v.scope === "TRUCK" ? "Truck" : "Trailer", entityId: v.unitId ?? "company",
        summary: `Ownership set from ${v.from}: ${v.shares.length ? v.shares.map((s) => `${s.pct}%${s.category ? ` (${s.category})` : ""}`).join(", ") : "no owner"}`,
        details: { shares: v.shares },
      });
    });
    revalidateAll();
    return { ok: true, data: { warning }, message: warning ? `Saved. ${warning}` : "Ownership saved." };
  } catch (e) {
    return fail(e);
  }
}

/** Group two trucks as a pair (fuel & expense reports show pair totals first). */
export async function savePair(truckAId: string, truckBId: string): Promise<ActionResult> {
  try {
    const user = await assertPermission("fleet:edit");
    if (!truckAId || !truckBId || truckAId === truckBId) throw new RuleError("Pick two different trucks.");
    const taken = await db.truckPair.findFirst({ where: { OR: [{ truckAId: { in: [truckAId, truckBId] } }, { truckBId: { in: [truckAId, truckBId] } }] } });
    if (taken) throw new RuleError("One of these trucks is already in a pair. Remove that pair first.");
    const [a, b] = await Promise.all([db.truck.findUniqueOrThrow({ where: { id: truckAId } }), db.truck.findUniqueOrThrow({ where: { id: truckBId } })]);
    const row = await db.truckPair.create({ data: { truckAId, truckBId } });
    await audit(db, { userId: user.id, action: "PAIR_UPDATED", entityType: "TruckPair", entityId: row.id, summary: `Paired #${a.unitNumber} / #${b.unitNumber}` });
    revalidateAll();
    return { ok: true, message: `#${a.unitNumber} / #${b.unitNumber} paired.` };
  } catch (e) {
    return fail(e);
  }
}

export async function deletePair(id: string): Promise<ActionResult> {
  try {
    const user = await assertPermission("fleet:edit");
    await db.truckPair.delete({ where: { id } });
    await audit(db, { userId: user.id, action: "PAIR_UPDATED", entityType: "TruckPair", entityId: id, summary: "Truck pair removed" });
    revalidateAll();
    return { ok: true, message: "Pair removed." };
  } catch (e) {
    return fail(e);
  }
}
