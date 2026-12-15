"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission } from "@/lib/auth";
import { dollarsToCents, formatMoney } from "@/lib/money";
import { fmtDay, fromDateInput } from "@/lib/dates";
import { ADVANCE_METHODS } from "@/lib/catalog";
import { payeeInfo, payeeWhere } from "@/lib/payroll";
import { auditOverride, daysApart, duplicateReason, guardDuplicate, type DuplicateHit } from "@/lib/duplicates";
import { type ActionResult, RuleError, dateStr, fail, invalid, optText, revalidateAll } from "@/lib/action-utils";

const schema = z
  .object({
    kind: z.enum(["ADVANCE", "REIMBURSEMENT"]),
    payeeType: z.enum(["DRIVER", "DISPATCHER", "CONTRACTOR"]),
    payeeId: z.string().min(1, "Choose the person"),
    date: dateStr("Date"),
    amount: z.string().trim().refine((v) => dollarsToCents(v) > 0 && dollarsToCents(v) <= 5_000_000, "Enter a positive amount"),
    method: z.enum(ADVANCE_METHODS),
    reference: optText,
    note: optText,
    repayMode: z.enum(["ALL", "FIXED"]).default("ALL"),
    repayPer: z.string().trim().optional(),
    duplicateReason,
  })
  .refine((v) => v.kind === "REIMBURSEMENT" || v.repayMode === "ALL" || dollarsToCents(v.repayPer ?? "") > 0, { path: ["repayPer"], message: "How much each settlement" });
export type AdvanceInput = z.input<typeof schema>;

/**
 * Record a cash advance (paid back on settlements) or a reimbursement (added to the next settlement at 100%).
 * Same person + same amount within 7 days is flagged as a possible duplicate.
 */
export async function saveAdvance(id: string | null, input: AdvanceInput): Promise<ActionResult> {
  try {
    const user = await assertPermission("advances:edit");
    const parsed = schema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    const cents = dollarsToCents(v.amount);
    const date = fromDateInput(v.date);
    const where = payeeWhere(v.payeeType, v.payeeId);
    const info = await payeeInfo(db, v.payeeType, v.payeeId);

    // Same person + same amount within 7 days (cash advances, including older adjustments on driver settlements).
    const near = await db.advance.findMany({ where: { ...where, amountCents: cents, kind: v.kind, voided: false, ...(id ? { id: { not: id } } : {}) }, select: { id: true, date: true, createdById: true } });
    const hitRow = near.find((a) => daysApart(a.date, date) <= 7);
    let hit: DuplicateHit | null = null;
    if (hitRow) {
      const by = hitRow.createdById ? await db.user.findUnique({ where: { id: hitRow.createdById }, select: { name: true } }) : null;
      hit = { message: `${info.name} already has a ${formatMoney(cents)} ${v.kind === "ADVANCE" ? "cash advance" : "reimbursement"} on ${fmtDay(hitRow.date)}${by ? ` (entered by ${by.name})` : ""}.`, href: `/advances?open=${hitRow.id}`, entityType: "Advance", entityId: hitRow.id };
    }
    if (!hit && v.payeeType === "DRIVER" && v.kind === "ADVANCE") {
      const adj = await db.settlement.findFirst({ where: { driverId: v.payeeId, isAdjustment: true, grossCents: -cents, createdAt: { gte: new Date(date.getTime() - 7 * 86400000), lte: new Date(date.getTime() + 8 * 86400000) } }, select: { id: true, createdAt: true } });
      if (adj) hit = { message: `${info.name} already has a −${formatMoney(cents)} adjustment on ${fmtDay(adj.createdAt)} on their settlements.`, href: `/settlements?tab=loads`, entityType: "Settlement", entityId: adj.id };
    }
    const reason = guardDuplicate(hit, v.duplicateReason);

    if (id) {
      const used = await db.payLine.count({ where: { advanceId: id } });
      if (used) throw new RuleError("This advance is already on a pay statement. Void it and enter a new one instead.");
    }
    const data = {
      kind: v.kind, payeeType: v.payeeType, driverId: null as string | null, dispatcherId: null as string | null, teamMemberId: null as string | null, ...where,
      date, amountCents: cents, method: v.method, reference: v.reference, note: v.note,
      repayMode: v.kind === "ADVANCE" ? v.repayMode : "ALL", repayPerCents: v.kind === "ADVANCE" && v.repayMode === "FIXED" ? dollarsToCents(v.repayPer!) : null,
    };
    await db.$transaction(async (tx) => {
      const row = id ? await tx.advance.update({ where: { id }, data }) : await tx.advance.create({ data: { ...data, createdById: user.id } });
      await audit(tx, {
        userId: user.id, action: id ? "ADVANCE_UPDATED" : "ADVANCE_CREATED", entityType: "Advance", entityId: row.id,
        summary: `${v.kind === "ADVANCE" ? "Cash advance" : "Reimbursement"} ${formatMoney(cents)} for ${info.name} (${v.method}${v.reference ? ` #${v.reference}` : ""})`,
      });
      await auditOverride(tx, user, reason, { entityType: "Advance", entityId: row.id, label: info.name }, hit);
    });
    revalidateAll();
    return { ok: true, message: v.kind === "ADVANCE" ? "Cash advance recorded. It is taken back on the next settlement(s)." : "Reimbursement recorded. It is added to the next settlement." };
  } catch (e) {
    return fail(e);
  }
}

export async function voidAdvance(id: string): Promise<ActionResult> {
  try {
    const user = await assertPermission("advances:edit");
    const used = await db.payLine.count({ where: { advanceId: id } });
    if (used) throw new RuleError("This advance is already on a pay statement and can't be voided. Cancel that statement first.");
    const a = await db.advance.update({ where: { id }, data: { voided: true } });
    await audit(db, { userId: user.id, action: "ADVANCE_VOIDED", entityType: "Advance", entityId: id, summary: `Voided ${a.kind.toLowerCase()} ${formatMoney(a.amountCents)}` });
    revalidateAll();
    return { ok: true, message: "Voided. Nothing was deleted; it no longer counts." };
  } catch (e) {
    return fail(e);
  }
}
