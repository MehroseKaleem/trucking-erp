"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission } from "@/lib/auth";
import { dollarsToCents, formatMoney } from "@/lib/money";
import { fmtDay, fromDateInput, todayInCompanyTz } from "@/lib/dates";
import { allowedCodes } from "@/lib/lists";
import { auditOverride, duplicateReason, guardDuplicate, type DuplicateHit } from "@/lib/duplicates";
import { type ActionResult, RuleError, dateStr, fail, invalid, optText, reqText, revalidateAll } from "@/lib/action-utils";
import { findDuplicateFuel, refreshMpg, syncFuelExpense } from "@/lib/fuel";

const notFuture = (d: string) => d <= todayInCompanyTz();

// ───────────────────────────── Expenses ─────────────────────────────

const expenseSchema = z.object({
  date: dateStr("Date").refine(notFuture, "Can't be in the future"),
  category: z.string().trim().min(1, "Choose a category"),
  payee: reqText("Payee"),
  description: reqText("Description"),
  truckId: optText,
  trailerId: optText,
  loadId: optText,
  method: z.string().trim().min(1),
  amount: z.string().trim().refine((v) => dollarsToCents(v) > 0 && dollarsToCents(v) <= 100_000_000, "Enter a positive amount up to $1,000,000"),
  duplicateReason,
});
export type ExpenseInput = z.input<typeof expenseSchema>;

/** Same expense already saved? Same date + payee + amount + truck. */
async function findDuplicateExpense(v: { date: Date; payee: string; amountCents: number; truckId: string | null }, excludeId: string | null): Promise<DuplicateHit | null> {
  const hit = await db.expense.findFirst({
    where: { ...(excludeId ? { id: { not: excludeId } } : {}), date: v.date, amountCents: v.amountCents, truckId: v.truckId, payee: { equals: v.payee, mode: "insensitive" } },
    select: { id: true, payee: true, amountCents: true, date: true },
  });
  return hit ? { message: `${formatMoney(hit.amountCents)} to ${hit.payee} on ${fmtDay(hit.date)} is already saved for the same truck.`, href: `/expenses?open=${hit.id}`, entityType: "Expense", entityId: hit.id } : null;
}

export async function saveExpense(id: string | null, input: ExpenseInput): Promise<ActionResult> {
  try {
    const user = await assertPermission("expenses:edit");
    const parsed = expenseSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const { amount, date, duplicateReason: why, ...v } = parsed.data;
    const existing = id ? await db.expense.findUniqueOrThrow({ where: { id } }) : null;
    if (existing?.source === "FUEL") throw new RuleError("This expense comes from a fuel receipt. Edit it in Fuel & Mileage so both stay the same.");
    if (existing?.source === "MAINTENANCE") throw new RuleError("This expense comes from a maintenance service. Edit it in Maintenance so both stay the same.");
    if (!(await allowedCodes("EXPENSE_CATEGORY", existing?.category)).has(v.category)) return { ok: false, error: "Choose a category from the list.", fieldErrors: { category: "Choose from the list" } };
    const data = { ...v, date: fromDateInput(date), amountCents: dollarsToCents(amount) };
    const hit = await findDuplicateExpense({ date: data.date, payee: data.payee, amountCents: data.amountCents, truckId: data.truckId }, id);
    const reason = guardDuplicate(hit, why);
    await db.$transaction(async (tx) => {
      const row = id ? await tx.expense.update({ where: { id }, data }) : await tx.expense.create({ data });
      await audit(tx, {
        userId: user.id, action: id ? "EXPENSE_UPDATED" : "EXPENSE_CREATED", entityType: "Expense", entityId: row.id,
        summary: `${id ? "Updated" : "Recorded"} expense ${formatMoney(row.amountCents)} — ${row.payee}`,
      });
      await auditOverride(tx, user, reason, { entityType: "Expense", entityId: row.id, label: row.payee }, hit);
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
    const row = await db.expense.findUniqueOrThrow({ where: { id } });
    if (row.source === "FUEL" || row.source === "MAINTENANCE") throw new RuleError(`This expense comes from ${row.source === "FUEL" ? "a fuel receipt" : "a maintenance service"}. Delete that record instead, so both stay the same.`);
    await db.$transaction(async (tx) => {
      await tx.expense.delete({ where: { id } });
      await audit(tx, { userId: user.id, action: "EXPENSE_DELETED", entityType: "Expense", entityId: id, summary: `Deleted expense ${formatMoney(row.amountCents)} — ${row.payee}`, details: { ...row, date: row.date.toISOString() } });
    });
    revalidateAll();
    return { ok: true, message: "Expense deleted." };
  } catch (e) {
    return fail(e);
  }
}

// ───────────────────────────── Fuel receipts ─────────────────────────────
// Every fuel receipt has its fuel expense, created and kept in step automatically.

const fuelSchema = z
  .object({
    date: dateStr("Date").refine(notFuture, "Can't be in the future"),
    kind: z.enum(["FUEL", "NON_FUEL", "REEFER"]).default("FUEL"),
    truckId: optText,
    trailerId: optText,
    driverId: optText,
    location: reqText("Station & city"),
    state: z.string().trim().optional().transform((s) => (s ? s.toUpperCase() : null)),
    description: optText,
    gallons: z.string().trim().optional(),
    pricePerGallon: z.string().trim().optional(),
    total: z.string().trim().optional(),
    odometer: z.string().trim().optional(),
    paymentCard: optText,
    cardLast4: z.string().trim().optional().refine((v) => !v || /^\d{4}$/.test(v), "Last 4 digits").transform((v) => v || null),
    duplicateReason,
  })
  .superRefine((v, ctx) => {
    if (v.kind === "REEFER" && !v.trailerId) ctx.addIssue({ code: "custom", path: ["trailerId"], message: "Reefer fuel goes on the trailer" });
    if (v.kind !== "REEFER" && !v.truckId) ctx.addIssue({ code: "custom", path: ["truckId"], message: "Select a truck" });
    if (v.kind === "FUEL") {
      if (!(Number(v.gallons) > 0 && Number(v.gallons) <= 400)) ctx.addIssue({ code: "custom", path: ["gallons"], message: "0–400 gallons" });
      if (!(Number(v.pricePerGallon) > 0 && Number(v.pricePerGallon) < 20)) ctx.addIssue({ code: "custom", path: ["pricePerGallon"], message: "Enter $/gal, e.g. 3.699" });
      if (!v.odometer || !/^\d+$/.test(v.odometer)) ctx.addIssue({ code: "custom", path: ["odometer"], message: "Enter the odometer reading" });
      if (!v.state || v.state.length !== 2) ctx.addIssue({ code: "custom", path: ["state"], message: "Use 2-letter state" });
    } else if (v.kind === "REEFER") {
      if (!(Number(v.gallons) > 0)) ctx.addIssue({ code: "custom", path: ["gallons"], message: "Enter gallons" });
      if (!(Number(v.pricePerGallon) > 0)) ctx.addIssue({ code: "custom", path: ["pricePerGallon"], message: "Enter $/gal" });
    } else if (!(dollarsToCents(v.total ?? "") > 0)) ctx.addIssue({ code: "custom", path: ["total"], message: "Enter the amount" });
  });
export type FuelInput = z.input<typeof fuelSchema>;

export async function saveFuel(id: string | null, input: FuelInput): Promise<ActionResult> {
  try {
    const user = await assertPermission("fuel:edit");
    const parsed = fuelSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    const gallonsTenths = v.kind === "NON_FUEL" ? null : Math.round(Number(v.gallons) * 10);
    const pricePerGalMils = v.kind === "NON_FUEL" ? null : Math.round(Number(v.pricePerGallon) * 1000);
    // total = gallons × $/gal, rounded to the cent
    const totalCents = v.kind === "NON_FUEL" ? dollarsToCents(v.total!) : Math.round((gallonsTenths! * pricePerGalMils!) / 100);
    const odometer = v.kind === "FUEL" ? Number(v.odometer) : null;
    const date = fromDateInput(v.date);
    const truckId = v.kind === "REEFER" ? null : v.truckId;
    const trailerId = v.kind === "REEFER" ? v.trailerId : null;
    const cardLast4 = v.cardLast4 ?? (v.paymentCard?.match(/(\d{4})\D*$/)?.[1] ?? null);

    const dup = await findDuplicateFuel(db, { date, truckId, trailerId, totalCents, cardLast4, kind: v.kind }, id);
    const hit: DuplicateHit | null = dup ? { message: `A ${formatMoney(dup.totalCents)} purchase at ${dup.location} on ${fmtDay(dup.date)} is already saved for this unit and card.`, href: `/fuel?open=${dup.id}`, entityType: "FuelPurchase", entityId: dup.id } : null;
    const reason = guardDuplicate(hit, v.duplicateReason);

    const msg = await db.$transaction(async (tx) => {
      if (odometer != null && truckId) {
        // A fill can't show a lower odometer than an earlier fill, or a higher one than a later fill.
        const earlierHigher = await tx.fuelPurchase.findFirst({ where: { truckId, kind: "FUEL", odometer: { gte: odometer }, date: { lt: date }, ...(id ? { id: { not: id } } : {}) } });
        if (earlierHigher) throw new RuleError(`Odometer ${odometer.toLocaleString()} is not above the earlier reading of ${earlierHigher.odometer!.toLocaleString()} (${fmtDay(earlierHigher.date)}).`);
      }
      const data = {
        date, kind: v.kind, truckId, trailerId, driverId: v.driverId, location: v.location, state: v.state, description: v.description,
        gallonsTenths, pricePerGalMils, totalCents, odometer, paymentCard: v.paymentCard, cardLast4,
      };
      const before = id ? await tx.fuelPurchase.findUniqueOrThrow({ where: { id } }) : null;
      const row = id ? await tx.fuelPurchase.update({ where: { id }, data }) : await tx.fuelPurchase.create({ data });
      await syncFuelExpense(tx, row);
      if (truckId) await refreshMpg(tx, truckId);
      if (before?.truckId && before.truckId !== truckId) await refreshMpg(tx, before.truckId);
      const unit = truckId ? `Unit ${(await tx.truck.findUniqueOrThrow({ where: { id: truckId } })).unitNumber}` : (await tx.trailer.findUniqueOrThrow({ where: { id: trailerId! } })).unitNumber;
      await audit(tx, {
        userId: user.id, action: id ? "FUEL_UPDATED" : "FUEL_CREATED", entityType: "FuelPurchase", entityId: row.id,
        summary: `${id ? "Updated" : "Logged"} ${v.kind === "NON_FUEL" ? "non-fuel purchase" : v.kind === "REEFER" ? "reefer fuel" : "fuel"} for ${unit} — ${formatMoney(totalCents)}`,
        details: before ? { before: { totalCents: before.totalCents, date: before.date.toISOString() } } : undefined,
      });
      await auditOverride(tx, user, reason, { entityType: "FuelPurchase", entityId: row.id, label: "fuel receipt" }, hit);
      const fresh = await tx.fuelPurchase.findUniqueOrThrow({ where: { id: row.id }, select: { mpgTenths: true } });
      return `${id ? "Receipt updated" : "Receipt logged"}: ${formatMoney(totalCents)}${fresh.mpgTenths ? ` · ${(fresh.mpgTenths / 10).toFixed(1)} MPG` : ""}. Its expense is ${id ? "updated" : "recorded"} too.`;
    });
    revalidateAll();
    return { ok: true, message: msg };
  } catch (e) {
    return fail(e);
  }
}

/** Kept for older callers: log a new receipt. */
export async function logFuel(input: FuelInput): Promise<ActionResult> {
  return saveFuel(null, input);
}

export async function deleteFuel(id: string): Promise<ActionResult> {
  try {
    const user = await assertPermission("fuel:edit");
    await db.$transaction(async (tx) => {
      const row = await tx.fuelPurchase.delete({ where: { id } });
      // The receipt's own expense goes with it, so the fuel log and Expenses stay the same.
      if (row.expenseId) await tx.expense.deleteMany({ where: { id: row.expenseId } });
      if (row.truckId) await refreshMpg(tx, row.truckId);
      await audit(tx, { userId: user.id, action: "FUEL_DELETED", entityType: "FuelPurchase", entityId: id, summary: `Deleted fuel receipt ${formatMoney(row.totalCents)} at ${row.location} (and its expense)` });
    });
    revalidateAll();
    return { ok: true, message: "Fuel receipt and its expense deleted." };
  } catch (e) {
    return fail(e);
  }
}

/** A fuel expense typed in Expenses (no receipt): add the receipt details so it shows properly in the fuel log. */
export async function linkExpenseToFuel(expenseId: string, input: FuelInput): Promise<ActionResult> {
  try {
    await assertPermission("fuel:edit");
    const exp = await db.expense.findUniqueOrThrow({ where: { id: expenseId } });
    if (exp.source === "FUEL") throw new RuleError("This expense already has a fuel receipt.");
    const res = await saveFuel(null, { ...input, duplicateReason: "Receipt details added to an existing fuel expense" });
    if (!res.ok) return res;
    // The new receipt made its own expense; remove the old typed one so the amount is not counted twice.
    const created = await db.fuelPurchase.findFirst({ where: { date: fromDateInput(input.date) }, orderBy: { createdAt: "desc" }, select: { expenseId: true } });
    if (created?.expenseId && created.expenseId !== expenseId) await db.expense.delete({ where: { id: expenseId } });
    revalidateAll();
    return { ok: true, message: "Fuel receipt added. The fuel log, Expenses and Reports now match." };
  } catch (e) {
    return fail(e);
  }
}
