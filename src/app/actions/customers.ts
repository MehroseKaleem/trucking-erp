"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission } from "@/lib/auth";
import { dollarsToCents } from "@/lib/money";
import { type ActionResult, fail, invalid, optText, pctToBps, reqText, revalidateAll } from "@/lib/action-utils";
import { auditOverride, duplicateReason, guardDuplicate, type DuplicateHit } from "@/lib/duplicates";

const customerSchema = z.object({
  name: reqText("Company name"),
  shortName: optText,
  type: z.enum(["BROKER", "SHIPPER"]),
  mcNumber: z.string().trim().optional().refine((v) => !v || /^\d{4,8}$/.test(v), "MC # is 4–8 digits").transform((v) => v || null),
  dotNumber: z.string().trim().optional().refine((v) => !v || /^\d{4,8}$/.test(v), "DOT # is 4–8 digits").transform((v) => v || null),
  city: optText,
  state: z.string().trim().optional().refine((v) => !v || v.length === 2, "Use 2-letter state").transform((v) => (v ? v.toUpperCase() : null)),
  contactName: optText,
  contactPhone: optText,
  contactEmail: z.string().trim().optional().refine((v) => !v || z.email().safeParse(v).success, "Invalid email").transform((v) => v || null),
  paymentTermsDays: z.coerce.number().int("Whole days").min(0, "0–120 days").max(120, "0–120 days"),
  quickPay: z.string().trim().optional().refine((v) => !v || (Number(v) >= 0 && Number(v) <= 20), "0–20%"),
  creditRating: z.string().trim().min(1).max(3),
  creditLimit: z.string().trim().refine((v) => { const c = dollarsToCents(v || "0"); return c >= 0 && c <= 1_000_000_000; }, "Enter $0 to $10,000,000"),
  priorRevenue: z.string().trim().optional().refine((v) => { const c = dollarsToCents(v || "0"); return c >= 0 && c <= 2_000_000_000; }, "Enter $0 to $20,000,000"),
  active: z.boolean().default(true),
  duplicateReason,
});
export type CustomerInput = z.input<typeof customerSchema>;

export async function saveCustomer(id: string | null, input: CustomerInput): Promise<ActionResult> {
  try {
    const user = await assertPermission("customers:edit");
    const parsed = customerSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const { quickPay, creditLimit, priorRevenue, duplicateReason: why, ...v } = parsed.data;
    // Same broker / shipper already saved? Same MC number.
    const same = v.mcNumber ? await db.customer.findFirst({ where: { mcNumber: v.mcNumber, ...(id ? { id: { not: id } } : {}) }, select: { id: true, name: true } }) : null;
    const hit: DuplicateHit | null = same ? { message: `${same.name} already has MC #${v.mcNumber}.`, href: `/customers?q=${encodeURIComponent(same.name)}`, entityType: "Customer", entityId: same.id } : null;
    const reason = guardDuplicate(hit, why);
    const data = { ...v, quickPayBps: quickPay ? pctToBps(quickPay) : null, creditLimitCents: dollarsToCents(creditLimit || "0"), priorRevenueCents: dollarsToCents(priorRevenue || "0") };
    await db.$transaction(async (tx) => {
      const row = id ? await tx.customer.update({ where: { id }, data }) : await tx.customer.create({ data });
      await audit(tx, {
        userId: user.id, action: id ? "CUSTOMER_UPDATED" : "CUSTOMER_CREATED", entityType: "Customer", entityId: row.id,
        summary: `${v.name} ${id ? "updated" : "added"}`,
      });
      await auditOverride(tx, user, reason, { entityType: "Customer", entityId: row.id, label: v.name }, hit);
    });
    revalidateAll();
    return { ok: true, message: id ? `${v.name} updated.` : `${v.name} added.` };
  } catch (e) {
    return fail(e);
  }
}
