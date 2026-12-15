import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { DriverPortal } from "./portal";

export const metadata = { title: "Driver Portal · Trucking ERP" };

export default async function DriverPage() {
  const user = await requireUser();
  if (user.role !== "DRIVER" || !user.driverId) redirect("/dashboard");

  const driver = await db.driver.findUniqueOrThrow({
    where: { id: user.driverId },
    include: { truck: { select: { unitNumber: true, make: true, model: true, year: true } } },
  });
  const [active, settlements] = await Promise.all([
    db.load.findFirst({
      where: { driverId: driver.id, status: { in: ["BOOKED", "AT_PICKUP", "IN_TRANSIT"] } },
      orderBy: { pickupDate: "asc" },
      include: { stops: { orderBy: { sequence: "asc" } }, customer: { select: { name: true } } },
    }),
    db.settlement.findMany({
      where: { driverId: driver.id },
      orderBy: { createdAt: "desc" },
      take: 20,
      include: { load: { select: { loadNumber: true } } },
    }),
  ]);

  return (
    <DriverPortal
      ownerId={user.impersonatorId}
      driver={{
        name: driver.name,
        taxClass: driver.taxClass,
        cdlNumber: driver.cdlNumber,
        hosHoursLeft: Number(driver.hosHoursLeft),
        currentLocation: driver.currentLocation,
        truck: driver.truck,
        payMethod: driver.payMethod,
        payRate: driver.payRate,
      }}
      load={active}
      settlements={settlements}
    />
  );
}
