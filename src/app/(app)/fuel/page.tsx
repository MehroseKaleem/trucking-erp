import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { FuelView } from "./fuel-view";

export const metadata = { title: "Fuel & Mileage · Trucking ERP" };

export default async function FuelPage() {
  const user = await requireUser("fuel:view");
  const [purchases, trucks, drivers] = await Promise.all([
    db.fuelPurchase.findMany({
      orderBy: [{ date: "desc" }, { odometer: "desc" }],
      include: { truck: { select: { unitNumber: true } }, driver: { select: { name: true } } },
    }),
    db.truck.findMany({ orderBy: { unitNumber: "asc" }, select: { id: true, unitNumber: true, odometer: true, make: true, driver: { select: { id: true } } } }),
    db.driver.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  return <FuelView purchases={purchases} trucks={trucks} drivers={drivers} canEdit={can(user.role, "fuel:edit")} />;
}
