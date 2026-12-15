import "server-only";
import { db } from "@/lib/db";

export async function getFleetData() {
  const [trucks, trailers, drivers, dispatchers] = await Promise.all([
    db.truck.findMany({
      orderBy: { unitNumber: "asc" },
      include: { driver: { select: { id: true, name: true } }, dispatcher: { select: { id: true, name: true } } },
    }),
    db.trailer.findMany({
      orderBy: { unitNumber: "asc" },
      include: { loads: { where: { status: { in: ["BOOKED", "AT_PICKUP", "IN_TRANSIT"] } }, select: { loadNumber: true }, take: 1 } },
    }),
    db.driver.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, truckId: true } }),
    db.dispatcher.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  return { trucks, trailers, drivers, dispatchers };
}
export type FleetData = Awaited<ReturnType<typeof getFleetData>>;
