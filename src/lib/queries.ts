import "server-only";
import { db } from "./db";

import type { Prisma } from "@prisma/client";

/**
 * Loads with everything list/board views need.
 * scope "all": newest first, capped (the Loads page searches within this window).
 * scope "board": everything still moving, plus loads finished in the last 30 days.
 * scope "active": only loads not yet paid (dashboard).
 */
export async function getLoadRows(scope: "all" | "board" | "active" = "all", take = 1000, onlyDispatcherId?: string | null) {
  // The board shows every paid load (the Loads page and the board count the same paid loads).
  const base: Prisma.LoadWhereInput =
    scope === "board" ? { status: { not: "CANCELLED" }, holding: false }
      : scope === "active" ? { status: { notIn: ["PAID", "CANCELLED"] } }
        : { status: { not: "CANCELLED" } };
  // A dispatcher sees only their own loads (plus loads nobody has taken yet).
  const where: Prisma.LoadWhereInput = onlyDispatcherId ? { AND: [base, { OR: [{ dispatcherId: onlyDispatcherId }, { dispatcherId: null }] }] } : base;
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
      charges: { orderBy: { createdAt: "asc" } },
      invoice: { select: { number: true, status: true } },
      settlement: { select: { status: true, netCents: true } },
    },
  });
  return loads;
}
export type LoadRow = Awaited<ReturnType<typeof getLoadRows>>[number];

/** Drivers, trucks and trailers for the dispatch dialog. Pay terms are left out for roles that may not see driver pay. */
export async function getDispatchResources(showPay = true) {
  const [drivers, trucks, trailers, company] = await Promise.all([
    db.driver.findMany({
      where: { active: true },
      orderBy: { name: "asc" },
      include: { truck: { select: { id: true, unitNumber: true, status: true } } },
    }),
    db.truck.findMany({
      orderBy: { unitNumber: "asc" },
      select: {
        id: true, unitNumber: true, status: true, make: true, model: true, truckType: true,
        insideLengthIn: true, insideWidthIn: true, insideHeightIn: true, rearDoorWidthIn: true, rearDoorHeightIn: true, sideDoorWidthIn: true, sideDoorHeightIn: true,
        deckHeightIn: true, liftgateWidthIn: true, liftgateDepthIn: true, liftgateCapacityLbs: true, maxPayloadLbs: true,
        equipment: { select: { item: true, count: true } },
      },
    }),
    db.trailer.findMany({ orderBy: { unitNumber: "asc" }, select: { id: true, unitNumber: true, status: true, type: true } }),
    db.company.findFirst({ select: { hosPlanningMph: true, hosMaxHours: true, hosEnabled: true, expiredPaperPolicy: true } }),
  ]);
  return {
    drivers: drivers.map((d) => ({
      id: d.id,
      name: d.name,
      status: d.status,
      currentLocation: d.currentLocation,
      homeTerminal: d.homeTerminal,
      hosHoursLeft: Number(d.hosHoursLeft),
      payMethod: showPay ? d.payMethod : null,
      payRate: showPay ? d.payRate : null,
      taxClass: d.taxClass,
      truck: d.truck,
    })),
    trucks,
    trailers,
    hos: { planningMph: company?.hosPlanningMph ?? 55, maxHours: company?.hosMaxHours ?? 11 },
    hosEnabled: company?.hosEnabled ?? true,
    paperPolicy: company?.expiredPaperPolicy === "BLOCK" ? ("BLOCK" as const) : ("WARN" as const),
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
