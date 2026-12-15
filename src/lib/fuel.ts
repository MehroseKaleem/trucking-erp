import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";

type Tx = Prisma.TransactionClient;

const EXPENSE_CATEGORY_FOR = { FUEL: "FUEL", NON_FUEL: "NON_FUEL", REEFER: "REEFER_FUEL" } as const;

/** Same purchase already saved? Same date + truck (or trailer) + amount + card last 4 + kind. */
export async function findDuplicateFuel(
  tx: Tx | typeof db,
  v: { date: Date; truckId: string | null; trailerId: string | null; totalCents: number; cardLast4: string | null; kind: string },
  excludeId: string | null,
) {
  return tx.fuelPurchase.findFirst({
    where: {
      ...(excludeId ? { id: { not: excludeId } } : {}),
      date: v.date, totalCents: v.totalCents, kind: v.kind, truckId: v.truckId, trailerId: v.trailerId,
      ...(v.cardLast4 ? { OR: [{ cardLast4: v.cardLast4 }, { cardLast4: null }] } : {}),
    },
    select: { id: true, location: true, totalCents: true, date: true },
  });
}

/** Create or update the fuel expense that belongs to a fuel receipt. */
export async function syncFuelExpense(tx: Tx, f: { id: string; date: Date; kind: string; truckId: string | null; trailerId: string | null; location: string; description: string | null; gallonsTenths: number | null; pricePerGalMils: number | null; totalCents: number; expenseId: string | null; paymentCard: string | null }) {
  const desc = f.kind === "NON_FUEL"
    ? f.description || "Non-fuel purchase (DEF, oil, store)"
    : `${f.kind === "REEFER" ? "Reefer fuel" : "Diesel fuel"} (${((f.gallonsTenths ?? 0) / 10).toFixed(1)} gal @ $${((f.pricePerGalMils ?? 0) / 1000).toFixed(3)}/gal)`;
  const data = {
    date: f.date, category: EXPENSE_CATEGORY_FOR[f.kind as keyof typeof EXPENSE_CATEGORY_FOR] ?? "FUEL", payee: f.location.split(",")[0].trim(), truckId: f.truckId, trailerId: f.trailerId,
    description: desc, method: f.paymentCard ? "FUEL CARD" : "CARD", amountCents: f.totalCents, source: "FUEL", sourceId: f.id,
  };
  if (f.expenseId) {
    const exists = await tx.expense.findUnique({ where: { id: f.expenseId }, select: { id: true } });
    if (exists) return tx.expense.update({ where: { id: f.expenseId }, data });
  }
  const e = await tx.expense.create({ data });
  await tx.fuelPurchase.update({ where: { id: f.id }, data: { expenseId: e.id } });
  return e;
}

export async function refreshMpg(tx: Tx, truckId: string) {
  // Recalculate MPG for this truck's road-fuel fills in odometer order (reefer fuel never counts).
  const fills = await tx.fuelPurchase.findMany({ where: { truckId, kind: "FUEL", odometer: { not: null } }, orderBy: [{ odometer: "asc" }], select: { id: true, odometer: true, gallonsTenths: true, mpgTenths: true } });
  let prev: number | null = null;
  for (const f of fills) {
    const mpg = prev != null && f.gallonsTenths ? Math.round(((f.odometer! - prev) / (f.gallonsTenths / 10)) * 10) : null;
    if (mpg !== f.mpgTenths) await tx.fuelPurchase.update({ where: { id: f.id }, data: { mpgTenths: mpg } });
    prev = f.odometer;
  }
  const recent = await tx.fuelPurchase.findMany({ where: { truckId, kind: "FUEL", mpgTenths: { not: null } }, orderBy: { date: "desc" }, take: 5, select: { mpgTenths: true } });
  const truck = await tx.truck.findUniqueOrThrow({ where: { id: truckId } });
  const avg = recent.length ? Math.round(recent.reduce((s, r) => s + (r.mpgTenths ?? 0), 0) / recent.length) : truck.mpgTenths;
  const maxOdo = fills.length ? fills[fills.length - 1].odometer! : truck.odometer;
  await tx.truck.update({ where: { id: truckId }, data: { odometer: Math.max(truck.odometer, maxOdo), mpgTenths: avg } });
}

