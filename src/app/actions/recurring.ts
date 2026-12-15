"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission } from "@/lib/auth";
import { dollarsToCents, formatMoney } from "@/lib/money";
import { recordMonthlyExpenses } from "@/lib/recurring";
import { type ActionResult, fail, invalid, optText, reqText, revalidateAll } from "@/lib/action-utils";

const schema = z.object({
  name: reqText("Name"),
  category: z.string().min(1),
  payee: reqText("Payee"),
  amount: z.string().trim().refine((v) => dollarsToCents(v) > 0, "Enter the monthly amount"),
  truckId: optText,
  trailerId: optText,
  dayOfMonth: z.coerce.number().int().min(1, "1–28").max(28, "1–28"),
  startMonth: z.string().regex(/^\d{4}-\d{2}$/, "Start month"),
  endMonth: z.string().optional().refine((v) => !v || /^\d{4}-\d{2}$/.test(v), "End month").transform((v) => v || null),
  active: z.boolean().default(true),
});
export type RecurringInput = z.input<typeof schema>;

/** Monthly repeating expense (truck payment, ELD, software, safety contractor …). Recorded once per month — never twice. */
export async function saveRecurring(id: string | null, input: RecurringInput): Promise<ActionResult> {
  try {
    const user = await assertPermission("expenses:edit");
    const parsed = schema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const { amount, ...v } = parsed.data;
    const data = { ...v, amountCents: dollarsToCents(amount) };
    const row = id ? await db.recurringExpense.update({ where: { id }, data }) : await db.recurringExpense.create({ data });
    await audit(db, { userId: user.id, action: "RECURRING_UPDATED", entityType: "RecurringExpense", entityId: row.id, summary: `Monthly expense “${v.name}” ${formatMoney(row.amountCents)} ${id ? "updated" : "added"}` });
    const n = await recordMonthlyExpenses(null);
    revalidateAll();
    return { ok: true, message: `Saved.${n ? ` ${n} month${n === 1 ? "" : "s"} recorded.` : ""}` };
  } catch (e) {
    return fail(e);
  }
}
