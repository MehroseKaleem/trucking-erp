"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission } from "@/lib/auth";
import { dollarsToCents, formatMoney } from "@/lib/money";
import { fromDateInput } from "@/lib/dates";
import { POLICY_TYPES } from "@/lib/catalog";
import { recordMonthlyExpenses } from "@/lib/recurring";
import { auditOverride, duplicateReason, guardDuplicate, type DuplicateHit } from "@/lib/duplicates";
import { type ActionResult, RuleError, dateStr, fail, invalid, optText, reqText, revalidateAll } from "@/lib/action-utils";

const unitSchema = z.object({
  key: z.string(), // "T:<truckId>" or "R:<trailerId>"
  addedOn: dateStr("Added on"),
  removedOn: z.string().optional().refine((v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), "Invalid date"),
  amount: z.string().optional(),
  pct: z.string().optional(),
});

const schema = z
  .object({
    carrier: reqText("Insurance company"),
    policyNumber: reqText("Policy number"),
    type: z.enum(Object.keys(POLICY_TYPES) as [keyof typeof POLICY_TYPES, ...(keyof typeof POLICY_TYPES)[]]),
    startDate: dateStr("Start date"),
    endDate: dateStr("End date"),
    premium: z.string().trim().refine((v) => dollarsToCents(v) > 0, "Enter the premium"),
    premiumPeriod: z.enum(["MONTHLY", "YEARLY"]),
    splitMethod: z.enum(["EQUAL", "AMOUNT", "PERCENT"]),
    notes: optText,
    active: z.boolean().default(true),
    units: z.array(unitSchema),
    duplicateReason,
  })
  .refine((v) => v.endDate > v.startDate, { path: ["endDate"], message: "Must be after the start date" });
export type PolicyInput = z.input<typeof schema>;

/** One policy covering many trucks and trailers; the premium is split between them and recorded each month on each unit. */
export async function savePolicy(id: string | null, input: PolicyInput): Promise<ActionResult> {
  try {
    const user = await assertPermission("policies:edit");
    const parsed = schema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    const premiumCents = dollarsToCents(v.premium);
    if (v.splitMethod === "PERCENT") {
      const sum = v.units.filter((u) => !u.removedOn).reduce((s, u) => s + (Number(u.pct) || 0), 0);
      if (v.units.length && Math.abs(sum - 100) > 0.01) throw new RuleError(`Unit percentages add up to ${sum}%, not 100%.`);
    }
    const same = await db.insurancePolicy.findFirst({ where: { policyNumber: { equals: v.policyNumber, mode: "insensitive" }, ...(id ? { id: { not: id } } : {}) }, select: { id: true, carrier: true } });
    const hit: DuplicateHit | null = same ? { message: `Policy number ${v.policyNumber} is already saved (${same.carrier}).`, href: `/insurance?open=${same.id}`, entityType: "InsurancePolicy", entityId: same.id } : null;
    if (same) return { ok: false, error: hit!.message, duplicate: hit!, fieldErrors: { policyNumber: "Already saved" } };
    guardDuplicate(null, v.duplicateReason);

    const policy = await db.$transaction(async (tx) => {
      const data = {
        carrier: v.carrier, policyNumber: v.policyNumber, type: v.type, startDate: fromDateInput(v.startDate), endDate: fromDateInput(v.endDate),
        premiumCents, premiumPeriod: v.premiumPeriod, splitMethod: v.splitMethod, notes: v.notes, active: v.active,
      };
      const p = id ? await tx.insurancePolicy.update({ where: { id }, data }) : await tx.insurancePolicy.create({ data });
      await tx.policyUnit.deleteMany({ where: { policyId: p.id } });
      if (v.units.length) {
        await tx.policyUnit.createMany({
          data: v.units.map((u) => ({
            policyId: p.id,
            truckId: u.key.startsWith("T:") ? u.key.slice(2) : null,
            trailerId: u.key.startsWith("R:") ? u.key.slice(2) : null,
            addedOn: fromDateInput(u.addedOn),
            removedOn: u.removedOn ? fromDateInput(u.removedOn) : null,
            amountCents: v.splitMethod === "AMOUNT" ? dollarsToCents(u.amount || "0") : null,
            bps: v.splitMethod === "PERCENT" ? Math.round(Number(u.pct || 0) * 100) : null,
          })),
        });
      }
      await audit(tx, { userId: user.id, action: id ? "POLICY_UPDATED" : "POLICY_CREATED", entityType: "InsurancePolicy", entityId: p.id, summary: `${v.carrier} policy ${v.policyNumber} — ${formatMoney(premiumCents)} ${v.premiumPeriod.toLowerCase()}, ${v.units.length} unit(s)` });
      await auditOverride(tx, user, null, { entityType: "InsurancePolicy", entityId: p.id, label: v.policyNumber });
      return p;
    });
    const n = await recordMonthlyExpenses(policy.id);
    revalidateAll();
    return { ok: true, message: `Policy saved.${n ? ` ${n} monthly premium expense${n === 1 ? "" : "s"} recorded on the units.` : ""}` };
  } catch (e) {
    return fail(e);
  }
}
