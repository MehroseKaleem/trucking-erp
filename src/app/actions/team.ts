"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission } from "@/lib/auth";
import { dollarsToCents } from "@/lib/money";
import { fromDateInput } from "@/lib/dates";
import { allowedCodes } from "@/lib/lists";
import { auditOverride, duplicateReason, guardDuplicate, type DuplicateHit } from "@/lib/duplicates";
import { type ActionResult, fail, invalid, optDateStr, optText, reqText, revalidateAll } from "@/lib/action-utils";

const schema = z.object({
  name: reqText("Name"),
  kind: z.enum(["CONTRACTOR", "OFFICE", "OWNER", "OTHER"]),
  phone: optText,
  email: z.string().trim().optional().refine((v) => !v || z.email().safeParse(v).success, "Invalid email").transform((v) => v || null),
  address: optText,
  emergencyName: optText,
  emergencyPhone: optText,
  payType: z.string().min(1),
  payAmount: z.string().trim().optional(),
  paymentMethod: optText,
  taxId: optText,
  startDate: optDateStr,
  workerType: z.string().trim().default("1099"),
  notes: optText,
  employmentStatus: z.enum(["ACTIVE", "TERMINATED", "RESIGNED"]).default("ACTIVE"),
  endDate: optDateStr,
  active: z.boolean().default(true),
  duplicateReason,
});
export type TeamInput = z.input<typeof schema>;

/** Monthly contractors, office staff, owners and others — a full company record for each person. */
export async function saveTeamMember(id: string | null, input: TeamInput): Promise<ActionResult> {
  try {
    const user = await assertPermission("team:edit");
    const parsed = schema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const { payAmount, duplicateReason: why, ...v } = parsed.data;
    if (!(await allowedCodes("PAY_TYPE")).has(v.payType)) return { ok: false, error: "Choose a pay type from the list.", fieldErrors: { payType: "Choose from the list" } };
    if (v.employmentStatus !== "ACTIVE" && !v.endDate) return { ok: false, error: "Enter the date they left.", fieldErrors: { endDate: "Required" } };
    // Same person already saved? Same email or phone (across drivers, dispatchers and team).
    const digits = (v.phone ?? "").replace(/\D/g, "");
    const others = await db.teamMember.findMany({ where: id ? { id: { not: id } } : {}, select: { id: true, name: true, email: true, phone: true } });
    const same = others.find((o) => (v.email && o.email?.toLowerCase() === v.email.toLowerCase()) || (digits.length >= 7 && (o.phone ?? "").replace(/\D/g, "") === digits));
    const hit: DuplicateHit | null = same ? { message: `${same.name} already has the same ${v.email && same.email?.toLowerCase() === v.email.toLowerCase() ? "email" : "phone"}.`, href: "/team", entityType: "TeamMember", entityId: same.id } : null;
    const reason = guardDuplicate(hit, why);
    const data = {
      ...v, payAmountCents: payAmount ? dollarsToCents(payAmount) : 0,
      startDate: v.startDate ? fromDateInput(v.startDate) : null, endDate: v.endDate ? fromDateInput(v.endDate) : null,
      active: v.employmentStatus === "ACTIVE" ? v.active : false,
    };
    await db.$transaction(async (tx) => {
      const row = id ? await tx.teamMember.update({ where: { id }, data }) : await tx.teamMember.create({ data });
      await audit(tx, { userId: user.id, action: id ? "TEAM_UPDATED" : "TEAM_CREATED", entityType: "TeamMember", entityId: row.id, summary: `${v.name} ${id ? "updated" : "added"}` });
      await auditOverride(tx, user, reason, { entityType: "TeamMember", entityId: row.id, label: v.name }, hit);
    });
    revalidateAll();
    return { ok: true, message: id ? `${v.name} updated.` : `${v.name} added.` };
  } catch (e) {
    return fail(e);
  }
}
