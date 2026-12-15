"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission } from "@/lib/auth";
import { dollarsToCents, formatMoney } from "@/lib/money";
import { fromDateInput, todayInCompanyTz } from "@/lib/dates";
import { type ActionResult, RuleError, dateStr, fail, invalid, optText, reqText, revalidateAll } from "@/lib/action-utils";

const notFuture = (d: string) => d <= todayInCompanyTz();

// ───────────────────────────── Expenses ─────────────────────────────

const expenseSchema = z.object({
  date: dateStr("Date").refine(notFuture, "Can't be in the future"),
  category: z.enum(["FUEL", "FACTORING_FEES", "REPAIRS_MAINTENANCE", "TRUCK_PAYMENT", "INSURANCE", "TOLLS", "PERMITS_LICENSES", "OFFICE", "OTHER"]),
  payee: reqText("Payee"),
  description: reqText("Description"),
  truckId: optText,
  method: z.string().trim().min(1),
  amount: z.string().trim().refine((v) => dollarsToCents(v) > 0 && dollarsToCents(v) <= 100_000_000, "Enter a positive amount up to $1,000,000"),
});
export type ExpenseInput = z.input<typeof expenseSchema>;

export async function saveExpense(id: string | null, input: ExpenseInput): Promise<ActionResult> {
  try {
    const user = await assertPermission("expenses:edit");
    const parsed = expenseSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const { amount, date, ...v } = parsed.data;
    const data = { ...v, date: fromDateInput(date), amountCents: dollarsToCents(amount) };
    await db.$transaction(async (tx) => {
      const row = id ? await tx.expense.update({ where: { id }, data }) : await tx.expense.create({ data });
      await audit(tx, {
        userId: user.id, action: id ? "EXPENSE_UPDATED" : "EXPENSE_CREATED", entityType: "Expense", entityId: row.id,
        summary: `${id ? "Updated" : "Recorded"} expense ${formatMoney(row.amountCents)} — ${row.payee}`,
      });
    });
    revalidateAll();
    return { ok: true, message: id ? "Expense updated." : "Expense recorded." };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteExpense(id: string): Promise<ActionResult> {
  try {
    const user = await assertPermission("expenses:edit");
    await db.$transaction(async (tx) => {
      const row = await tx.expense.delete({ where: { id } });
      await audit(tx, { userId: user.id, action: "EXPENSE_DELETED", entityType: "Expense", entityId: id, summary: `Deleted expense ${formatMoney(row.amountCents)} — ${row.payee}`, details: { ...row, date: row.date.toISOString() } });
    });
    revalidateAll();
    return { ok: true, message: "Expense deleted." };
  } catch (e) {
    return fail(e);
  }
}

// ───────────────────────────── Fuel receipts ─────────────────────────────

const fuelSchema = z.object({
  date: dateStr("Date").refine(notFuture, "Can't be in the future"),
  truckId: z.string().min(1, "Select a truck"),
  driverId: optText,
  location: reqText("Station & city"),
  state: z.string().trim().length(2, "Use 2-letter state").transform((s) => s.toUpperCase()),
  gallons: z.string().trim().refine((v) => Number(v) > 0 && Number(v) <= 400, "0–400 gallons"),
  pricePerGallon: z.string().trim().refine((v) => Number(v) > 0 && Number(v) < 20, "Enter $/gal, e.g. 3.699"),
  odometer: z.coerce.number().int("Whole miles").positive("Enter the odometer reading").max(5_000_000, "Check the odometer"),
  paymentCard: optText,
  recordExpense: z.boolean(),
});
export type FuelInput = z.input<typeof fuelSchema>;

export async function logFuel(input: FuelInput): Promise<ActionResult> {
  try {
    const user = await assertPermission("fuel:edit");
    const parsed = fuelSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    const gallonsTenths = Math.round(Number(v.gallons) * 10);
    const pricePerGalMils = Math.round(Number(v.pricePerGallon) * 1000);
    // total = gallons × $/gal, rounded to the cent
    const totalCents = Math.round((gallonsTenths * pricePerGalMils) / 100);

    const msg = await db.$transaction(async (tx) => {
      const truck = await tx.truck.findUniqueOrThrow({ where: { id: v.truckId } });
      const prev = await tx.fuelPurchase.findFirst({ where: { truckId: v.truckId, odometer: { lt: v.odometer } }, orderBy: { odometer: "desc" } });
      // An earlier (or same-day) fill can't show a higher odometer than this one.
      const conflict = await tx.fuelPurchase.findFirst({ where: { truckId: v.truckId, odometer: { gte: v.odometer }, date: { lte: fromDateInput(v.date) } } });
      if (conflict) throw new RuleError(`Odometer ${v.odometer.toLocaleString()} is not above the earlier reading of ${conflict.odometer.toLocaleString()}.`);
      // MPG = miles since last fill ÷ gallons this fill
      const mpgTenths = prev ? Math.round(((v.odometer - prev.odometer) / (gallonsTenths / 10)) * 10) : null;

      const row = await tx.fuelPurchase.create({
        data: {
          date: fromDateInput(v.date), truckId: v.truckId, driverId: v.driverId, location: v.location, state: v.state,
          gallonsTenths, pricePerGalMils, totalCents, odometer: v.odometer, mpgTenths, paymentCard: v.paymentCard,
        },
      });

      // Keep the truck's odometer and average MPG current (average of its last 5 calculated fills).
      const recent = await tx.fuelPurchase.findMany({ where: { truckId: v.truckId, mpgTenths: { not: null } }, orderBy: { date: "desc" }, take: 5, select: { mpgTenths: true } });
      const avg = recent.length ? Math.round(recent.reduce((s, r) => s + (r.mpgTenths ?? 0), 0) / recent.length) : truck.mpgTenths;
      await tx.truck.update({ where: { id: truck.id }, data: { odometer: Math.max(truck.odometer, v.odometer), mpgTenths: avg } });

      if (v.recordExpense) {
        await tx.expense.create({
          data: {
            date: fromDateInput(v.date), category: "FUEL", payee: v.location.split(",")[0], truckId: v.truckId,
            description: `Diesel fuel (${(gallonsTenths / 10).toFixed(1)} gal @ $${(pricePerGalMils / 1000).toFixed(3)}/gal)`,
            method: "FUEL CARD", amountCents: totalCents,
          },
        });
      }
      await audit(tx, {
        userId: user.id, action: "FUEL_CREATED", entityType: "FuelPurchase", entityId: row.id,
        summary: `Fuel ${(gallonsTenths / 10).toFixed(1)} gal for Unit ${truck.unitNumber} — ${formatMoney(totalCents)}`,
      });
      return `Fuel receipt logged: ${formatMoney(totalCents)}${mpgTenths ? ` · ${(mpgTenths / 10).toFixed(1)} MPG` : ""}.`;
    });
    revalidateAll();
    return { ok: true, message: msg };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteFuel(id: string): Promise<ActionResult> {
  try {
    const user = await assertPermission("fuel:edit");
    await db.$transaction(async (tx) => {
      const row = await tx.fuelPurchase.delete({ where: { id } });
      await audit(tx, { userId: user.id, action: "FUEL_DELETED", entityType: "FuelPurchase", entityId: id, summary: `Deleted fuel receipt ${formatMoney(row.totalCents)} at ${row.location}` });
    });
    revalidateAll();
    return { ok: true, message: "Fuel receipt deleted." };
  } catch (e) {
    return fail(e);
  }
}
