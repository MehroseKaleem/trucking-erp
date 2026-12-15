import "server-only";
import { db } from "./db";
import type { DriverScope } from "./doc-access";

/** A driver's own truck, trailer and loads (what "My DOT papers" shows). */
export async function driverScope(driverId: string | null): Promise<DriverScope> {
  if (!driverId) return { truckIds: [], trailerIds: [], loadIds: [] };
  const [driver, loads] = await Promise.all([
    db.driver.findUnique({ where: { id: driverId }, select: { truckId: true } }),
    db.load.findMany({ where: { driverId }, select: { id: true, truckId: true, trailerId: true, status: true } }),
  ]);
  const active = loads.filter((l) => ["BOOKED", "AT_PICKUP", "IN_TRANSIT"].includes(l.status));
  return {
    truckIds: [driver?.truckId, ...active.map((l) => l.truckId)].filter(Boolean) as string[],
    trailerIds: active.map((l) => l.trailerId).filter(Boolean) as string[],
    loadIds: loads.map((l) => l.id),
  };
}

