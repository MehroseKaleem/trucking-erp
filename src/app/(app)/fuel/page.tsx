import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { FuelView } from "./fuel-view";

export const metadata = { title: "Fuel & Mileage · Trucking ERP" };

export default async function FuelPage() {
  const user = await requireUser("fuel:view");
  const [purchases, expenseOnly, trucks, trailers, drivers, pairs, imports] = await Promise.all([
    db.fuelPurchase.findMany({
      orderBy: [{ date: "desc" }, { odometer: "desc" }],
      include: { truck: { select: { unitNumber: true } }, trailer: { select: { unitNumber: true } }, driver: { select: { name: true } } },
    }),
    // Every fuel expense shows in the fuel log, even one typed in Expenses without a receipt.
    db.expense.findMany({
      where: { category: { in: ["FUEL", "NON_FUEL", "REEFER_FUEL"] }, OR: [{ source: null }, { source: { not: "FUEL" } }] },
      orderBy: { date: "desc" },
      include: { truck: { select: { unitNumber: true } }, trailer: { select: { unitNumber: true } } },
    }),
    db.truck.findMany({ orderBy: { unitNumber: "asc" }, select: { id: true, unitNumber: true, odometer: true, make: true, driver: { select: { id: true } } } }),
    db.trailer.findMany({ orderBy: { unitNumber: "asc" }, select: { id: true, unitNumber: true, type: true } }),
    db.driver.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.truckPair.findMany({ include: { truckA: { select: { unitNumber: true } }, truckB: { select: { unitNumber: true } } } }),
    db.fuelImport.findMany({ orderBy: { createdAt: "desc" }, take: 10 }),
  ]);
  return <FuelView purchases={purchases} expenseOnly={expenseOnly} trucks={trucks} trailers={trailers} drivers={drivers} pairs={pairs} imports={imports} canEdit={can(user.role, "fuel:edit")} />;
}
