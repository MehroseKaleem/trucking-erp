"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission } from "@/lib/auth";
import { dollarsToCents, formatMoney } from "@/lib/money";
import { fromDateInput } from "@/lib/dates";
import { type ActionResult, dateStr, fail, invalid, optText, revalidateAll } from "@/lib/action-utils";

const schema = z.object({
  truckId: z.string().min(1, "Choose the truck"),
  axle: z.coerce.number().int().min(1, "1–6").max(6, "1–6"),
  side: z.enum(["LEFT", "RIGHT"]),
  position: z.enum(["SINGLE", "INNER", "OUTER"]),
  dateChanged: dateStr("Date changed"),
  cost: z.string().trim().optional(),
  odometer: z.string().trim().optional().refine((v) => !v || /^\d+$/.test(v), "Whole miles"),
  brand: optText,
  model: optText,
  notes: optText,
  addExpense: z.boolean().optional(),
});
export type TireInput = z.input<typeof schema>;

/** Tire changed on a truck: axle, side, position, date, cost, odometer, brand and model — full history kept. */
export async function saveTire(input: TireInput): Promise<ActionResult> {
  try {
    const user = await assertPermission("maintenance:edit");
    const parsed = schema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    const costCents = v.cost ? dollarsToCents(v.cost) : 0;
    await db.$transaction(async (tx) => {
      const t = await tx.tireRecord.create({
        data: { truckId: v.truckId, axle: v.axle, side: v.side, position: v.position, dateChanged: fromDateInput(v.dateChanged), costCents, odometer: v.odometer ? Number(v.odometer) : null, brand: v.brand, model: v.model, notes: v.notes },
        include: { truck: { select: { unitNumber: true } } },
      });
      if (v.addExpense && costCents > 0) {
        await tx.expense.create({ data: { date: t.dateChanged, category: "TIRES", payee: v.brand ?? "Tire shop", description: `Tire: axle ${v.axle} ${v.side.toLowerCase()} ${v.position.toLowerCase()} (Unit ${t.truck.unitNumber})`, truckId: v.truckId, method: "CARD", amountCents: costCents, source: "TIRE", sourceId: t.id } });
      }
      await audit(tx, { userId: user.id, action: "TIRE_SAVED", entityType: "TireRecord", entityId: t.id, summary: `Tire changed on Unit ${t.truck.unitNumber}: axle ${v.axle} ${v.side} ${v.position} — ${formatMoney(costCents)}` });
    });
    revalidateAll();
    return { ok: true, message: "Tire record saved." };
  } catch (e) {
    return fail(e);
  }
}
