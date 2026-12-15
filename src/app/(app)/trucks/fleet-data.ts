import "server-only";
import { db } from "@/lib/db";
import { missingUnitPapers } from "@/lib/papers";

export async function getFleetData() {
  const [trucks, trailers, drivers, dispatchers, owners, shares, pairs, missing] = await Promise.all([
    db.truck.findMany({
      orderBy: { unitNumber: "asc" },
      include: { driver: { select: { id: true, name: true } }, dispatcher: { select: { id: true, name: true } }, equipment: { select: { item: true, count: true } } },
    }),
    db.trailer.findMany({
      orderBy: { unitNumber: "asc" },
      include: { loads: { where: { status: { in: ["BOOKED", "AT_PICKUP", "IN_TRANSIT"] } }, select: { loadNumber: true }, take: 1 } },
    }),
    db.driver.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, truckId: true } }),
    db.dispatcher.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.owner.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.ownerShare.findMany({ where: { effectiveTo: null }, select: { scope: true, truckId: true, trailerId: true, ownerId: true, bps: true, category: true, effectiveFrom: true } }),
    db.truckPair.findMany({ include: { truckA: { select: { unitNumber: true } }, truckB: { select: { unitNumber: true } } } }),
    missingUnitPapers(),
  ]);
  return { trucks, trailers, drivers, dispatchers, owners, shares, pairs, missing: Object.fromEntries(missing) };
}
export type FleetData = Awaited<ReturnType<typeof getFleetData>>;
