import "server-only";
import { db } from "./db";

import type { Prisma } from "@prisma/client";

/**
 * Loads with everything list/board views need.
 * scope "all": newest first, capped (the Loads page searches within this window).
 * scope "board": everything still moving, plus loads finished in the last 30 days.
 * scope "active": only loads not yet paid (dashboard).
 */
export async function getLoadRows(scope: "all" | "board" | "active" = "all", take = 1000) {
  const recent = new Date(Date.now() - 30 * 86400000);
  const where: Prisma.LoadWhereInput =
    scope === "board" ? { OR: [{ status: { notIn: ["PAID", "CANCELLED"] } }, { status: "PAID", updatedAt: { gte: recent } }] }
      : scope === "active" ? { status: { notIn: ["PAID", "CANCELLED"] } }
        : { status: { not: "CANCELLED" } };
  const loads = await db.load.findMany({
    where,
    take,
    orderBy: [{ pickupDate: "desc" }],
    include: {
      customer: { select: { id: true, name: true, shortName: true, mcNumber: true, paymentTermsDays: true } },
      driver: { select: { id: true, name: true } },
      truck: { select: { id: true, unitNumber: true } },
      trailer: { select: { id: true, unitNumber: true } },
      dispatcher: { select: { id: true, name: true } },
      stops: { orderBy: { sequence: "asc" } },
      invoice: { select: { number: true, status: true } },
      settlement: { select: { status: true, netCents: true } },
    },
  });
  return loads;
}
export type LoadRow = Awaited<ReturnType<typeof getLoadRows>>[number];

/** Drivers, trucks and trailers for the dispatch dialog. */
export async function getDispatchResources() {
  const [drivers, trucks, trailers, company] = await Promise.all([
    db.driver.findMany({
      where: { active: true },
      orderBy: { name: "asc" },
      include: { truck: { select: { id: true, unitNumber: true, status: true } } },
    }),
    db.truck.findMany({ orderBy: { unitNumber: "asc" }, select: { id: true, unitNumber: true, status: true, make: true, model: true } }),
    db.trailer.findMany({ orderBy: { unitNumber: "asc" }, select: { id: true, unitNumber: true, status: true, type: true } }),
    db.company.findFirst({ select: { hosPlanningMph: true, hosMaxHours: true } }),
  ]);
  return {
    drivers: drivers.map((d) => ({
      id: d.id,
      name: d.name,
      status: d.status,
      currentLocation: d.currentLocation,
      homeTerminal: d.homeTerminal,
      hosHoursLeft: Number(d.hosHoursLeft),
      payMethod: d.payMethod,
      payRate: d.payRate,
      taxClass: d.taxClass,
      truck: d.truck,
    })),
    trucks,
    trailers,
    hos: { planningMph: company?.hosPlanningMph ?? 55, maxHours: company?.hosMaxHours ?? 11 },
  };
}
export type DispatchResources = Awaited<ReturnType<typeof getDispatchResources>>;

export async function getCustomerOptions() {
  return db.customer.findMany({
    where: { active: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true, mcNumber: true },
  });
}
export type CustomerOption = Awaited<ReturnType<typeof getCustomerOptions>>[number];
