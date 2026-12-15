"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { LoadStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { AuthError, assertPermission, getCurrentUser } from "@/lib/auth";
import { dollarsToCents } from "@/lib/money";
import { fromDateTimeInput } from "@/lib/dates";
import { transitionLoad, WorkflowError } from "@/lib/load-workflow";

export type ActionResult<T = undefined> =
  | { ok: true; data?: T; message?: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

function fail(e: unknown): { ok: false; error: string } {
  if (e instanceof AuthError || e instanceof WorkflowError) return { ok: false, error: e.message };
  console.error(e);
  return { ok: false, error: "Something went wrong. Please try again." };
}

function revalidateLoads() {
  for (const p of ["/loads", "/dispatch", "/dashboard", "/drivers", "/trucks", "/settlements", "/accounting", "/driver"]) revalidatePath(p);
  revalidatePath("/", "layout"); // sidebar badges
}

// ───────────────────────── Validation ─────────────────────────

const positiveMoney = z
  .string()
  .trim()
  .refine((v) => dollarsToCents(v) > 0 && dollarsToCents(v) <= 50_000_000, "Enter a positive amount up to $500,000");
const optionalMoney = z
  .string()
  .trim()
  .optional()
  .refine((v) => !v || (dollarsToCents(v) >= 0 && dollarsToCents(v) <= 5_000_000), "Enter $0 to $50,000");

const stopSchema = z.object({
  type: z.enum(["PICKUP", "DELIVERY"]),
  facilityName: z.string().trim().max(200, "Too long").optional(),
  address: z.string().trim().max(500, "Too long").optional(),
  city: z.string().trim().min(1, "City is required").max(100),
  state: z.string().trim().length(2, "Use 2-letter state"),
  zip: z.string().trim().max(500, "Too long").optional(),
  // Date is required; time is optional (a date-only appointment is allowed).
  appointmentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date is required"),
  appointmentTime: z.string().trim().optional().refine((t) => !t || /^\d{2}:\d{2}(:\d{2})?$/.test(t), "Invalid time"),
  contactName: z.string().trim().max(500, "Too long").optional(),
  contactPhone: z.string().trim().max(500, "Too long").optional(),
});

const loadSchema = z
  .object({
    customerId: z.string().min(1, "Choose a broker or shipper"),
    brokerLoadNumber: z.string().trim().max(500, "Too long").optional(),
    rateConNumber: z.string().trim().max(500, "Too long").optional(),
    equipmentType: z.enum(["DRY_VAN", "REEFER", "FLATBED", "STEP_DECK", "CONESTOGA", "POWER_ONLY"]),
    commodity: z.string().trim().max(200, "Too long").optional(),
    weightLbs: z.coerce.number().int("Whole pounds").positive("Weight must be positive").max(80000, "Max 80,000 lbs"),
    temperature: z.string().trim().max(500, "Too long").optional(),
    totalMiles: z.coerce.number().int("Whole miles").positive("Miles must be a positive number").max(10_000, "Max 10,000 miles"),
    loadedMiles: z.coerce.number().int("Whole miles").positive("Miles must be a positive number").max(10_000, "Max 10,000 miles"),
    rate: positiveMoney,
    fuelAdvance: optionalMoney,
    notes: z.string().trim().max(500, "Too long").optional(),
    stops: z.array(stopSchema).min(2, "A load needs at least a pickup and a delivery").max(20, "Max 20 stops"),
  })
  .superRefine((v, ctx) => {
    if (v.loadedMiles > v.totalMiles) ctx.addIssue({ code: "custom", path: ["loadedMiles"], message: "Loaded miles can't exceed total miles" });
    if (v.fuelAdvance && dollarsToCents(v.fuelAdvance) > dollarsToCents(v.rate)) ctx.addIssue({ code: "custom", path: ["fuelAdvance"], message: "Advance can't exceed the load rate" });
    v.stops.forEach((s, i) => {
      // Same day as the previous stop is fine; only an earlier day is an error.
      const prev = v.stops[i - 1]?.appointmentDate;
      if (i > 0 && s.appointmentDate && prev && s.appointmentDate < prev) {
        ctx.addIssue({ code: "custom", path: ["stops", i, "appointmentDate"], message: "Can't be before the previous stop's date" });
      }
    });
    if (v.stops[0]?.type !== "PICKUP") ctx.addIssue({ code: "custom", path: ["stops"], message: "The first stop must be a pickup" });
    if (v.stops[v.stops.length - 1]?.type !== "DELIVERY") ctx.addIssue({ code: "custom", path: ["stops"], message: "The last stop must be a delivery" });
  });

export type LoadInput = z.input<typeof loadSchema>;

function fieldErrors(err: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of err.issues) {
    const key = issue.path.join(".");
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

function toLoadData(v: z.output<typeof loadSchema>) {
  const stops = v.stops.map((s, i) => ({
    sequence: i + 1,
    type: s.type,
    facilityName: s.facilityName || null,
    address: s.address || null,
    city: s.city,
    state: s.state.toUpperCase(),
    zip: s.zip || null,
    appointmentAt: fromDateTimeInput(`${s.appointmentDate}T${s.appointmentTime?.slice(0, 5) || "00:00"}`),
    hasTime: !!s.appointmentTime,
    contactName: s.contactName || null,
    contactPhone: s.contactPhone || null,
  }));
  return {
    load: {
      customerId: v.customerId,
      brokerLoadNumber: v.brokerLoadNumber || null,
      rateConNumber: v.rateConNumber || null,
      equipmentType: v.equipmentType,
      commodity: v.commodity || null,
      weightLbs: v.weightLbs,
      temperature: v.equipmentType === "REEFER" ? v.temperature || null : null,
      totalMiles: v.totalMiles,
      loadedMiles: v.loadedMiles,
      rateCents: dollarsToCents(v.rate),
      fuelAdvanceCents: v.fuelAdvance ? dollarsToCents(v.fuelAdvance) : 0,
      notes: v.notes || null,
      pickupDate: stops[0].appointmentAt,
      deliveryDate: stops[stops.length - 1].appointmentAt,
    },
    stops,
  };
}

async function nextLoadNumber(): Promise<string> {
  const rows = await db.load.findMany({ select: { loadNumber: true } });
  const max = rows.reduce((m, r) => Math.max(m, parseInt(r.loadNumber.replace(/\D/g, ""), 10) || 0), 9000);
  return `LD-${max + 1}`;
}

// ───────────────────────── Actions ─────────────────────────

export async function createLoad(input: LoadInput): Promise<ActionResult<{ id: string; loadNumber: string }>> {
  try {
    const user = await assertPermission("loads:edit");
    const parsed = loadSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Please fix the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };
    const { load, stops } = toLoadData(parsed.data);

    // Retry once if two people create a load at the same moment and collide on the number.
    for (let attempt = 0; attempt < 3; attempt++) {
      const loadNumber = await nextLoadNumber();
      try {
        const created = await db.$transaction(async (tx) => {
          const row = await tx.load.create({ data: { ...load, loadNumber, status: "AVAILABLE", stops: { create: stops } } });
          await audit(tx, { userId: user.id, action: "LOAD_CREATED", entityType: "Load", entityId: row.id, summary: `${loadNumber} created` });
          return row;
        });
        revalidateLoads();
        return { ok: true, data: { id: created.id, loadNumber }, message: `${loadNumber} booked and ready to dispatch.` };
      } catch (e) {
        if ((e as { code?: string }).code === "P2002" && attempt < 2) continue;
        throw e;
      }
    }
    return { ok: false, error: "Could not allocate a load number." };
  } catch (e) {
    return fail(e);
  }
}

export async function updateLoad(id: string, input: LoadInput): Promise<ActionResult> {
  try {
    const user = await assertPermission("loads:edit");
    const parsed = loadSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Please fix the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };
    const existing = await db.load.findUnique({ where: { id } });
    if (!existing) return { ok: false, error: "Load not found." };
    if (["DELIVERED", "INVOICED", "PAID"].includes(existing.status)) {
      return { ok: false, error: `${existing.loadNumber} is ${existing.status.toLowerCase()} and can no longer be edited.` };
    }
    const { load, stops } = toLoadData(parsed.data);
    await db.$transaction(async (tx) => {
      await tx.stop.deleteMany({ where: { loadId: id } });
      await tx.load.update({ where: { id }, data: { ...load, stops: { create: stops } } });
      await audit(tx, { userId: user.id, action: "LOAD_UPDATED", entityType: "Load", entityId: id, summary: `${existing.loadNumber} updated` });
    });
    revalidateLoads();
    return { ok: true, message: `${existing.loadNumber} updated.` };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteLoad(id: string): Promise<ActionResult> {
  try {
    const user = await assertPermission("loads:edit");
    const load = await db.load.findUnique({ where: { id }, include: { settlement: true, invoice: true } });
    if (!load) return { ok: false, error: "Load not found." };
    if (load.settlement || load.invoice || !["AVAILABLE", "BOOKED", "CANCELLED"].includes(load.status)) {
      return { ok: false, error: `${load.loadNumber} is already moving or billed. Only Available or Booked loads can be deleted.` };
    }
    await db.$transaction(async (tx) => {
      if (load.status === "BOOKED" && load.driverId) await tx.driver.update({ where: { id: load.driverId }, data: { status: "AVAILABLE" } });
      await tx.load.delete({ where: { id } });
      await audit(tx, { userId: user.id, action: "LOAD_DELETED", entityType: "Load", entityId: id, summary: `${load.loadNumber} deleted` });
    });
    revalidateLoads();
    return { ok: true, message: `${load.loadNumber} deleted.` };
  } catch (e) {
    return fail(e);
  }
}

const dispatchSchema = z.object({
  loadId: z.string().min(1),
  driverId: z.string().min(1, "Choose a driver"),
  truckId: z.string().optional(),
  trailerId: z.string().optional(),
});

/** Assign an Available load to an Available driver (and truck). Pay terms are locked now. */
export async function dispatchLoad(input: z.input<typeof dispatchSchema>): Promise<ActionResult> {
  try {
    const user = await assertPermission("dispatch");
    const v = dispatchSchema.parse(input);

    const result = await db.$transaction(async (tx) => {
      const load = await tx.load.findUnique({ where: { id: v.loadId } });
      if (!load) throw new WorkflowError("Load not found.");
      if (load.status !== "AVAILABLE") throw new WorkflowError(`${load.loadNumber} is already dispatched.`);

      const driver = await tx.driver.findUnique({ where: { id: v.driverId }, include: { truck: true } });
      if (!driver || !driver.active) throw new WorkflowError("Driver not found.");
      if (driver.status !== "AVAILABLE") throw new WorkflowError(`${driver.name} is not Available and cannot be dispatched.`);

      const truckId = v.truckId || driver.truckId;
      if (!truckId) throw new WorkflowError(`${driver.name} has no truck assigned. Pick a truck.`);
      const truck = await tx.truck.findUnique({ where: { id: truckId } });
      if (!truck) throw new WorkflowError("Truck not found.");
      if (truck.status === "MAINTENANCE" || truck.status === "INACTIVE") throw new WorkflowError(`Unit ${truck.unitNumber} is in the shop and can't be dispatched.`);

      // Guarded updates: fail if the load or driver changed since we read them.
      const lu = await tx.load.updateMany({
        where: { id: load.id, status: "AVAILABLE" },
        data: {
          status: "BOOKED",
          driverId: driver.id,
          truckId: truck.id,
          trailerId: v.trailerId || null,
          dispatcherId: user.dispatcherId ?? truck.dispatcherId ?? null,
          lockedPayMethod: driver.payMethod,
          lockedPayRate: driver.payRate,
          dispatchedAt: new Date(),
        },
      });
      const du = await tx.driver.updateMany({ where: { id: driver.id, status: "AVAILABLE" }, data: { status: "ON_LOAD" } });
      if (lu.count !== 1 || du.count !== 1) throw new WorkflowError("This load or driver was just dispatched by someone else. Refresh and try again.");
      if (v.trailerId) await tx.trailer.update({ where: { id: v.trailerId }, data: { status: "IN_USE" } });

      await audit(tx, {
        userId: user.id,
        action: "LOAD_DISPATCHED",
        entityType: "Load",
        entityId: load.id,
        summary: `${load.loadNumber} dispatched to ${driver.name} (Unit ${truck.unitNumber})`,
        details: { driverId: driver.id, truckId: truck.id, payMethod: driver.payMethod, payRate: driver.payRate },
      });
      await audit(tx, {
        userId: user.id,
        action: "LOAD_STATUS_CHANGED",
        entityType: "Load",
        entityId: load.id,
        summary: `${load.loadNumber}: Available → Booked`,
        details: { from: "AVAILABLE", to: "BOOKED" },
      });
      return `${load.loadNumber} dispatched to ${driver.name}.`;
    });

    revalidateLoads();
    return { ok: true, message: result };
  } catch (e) {
    return fail(e);
  }
}

export async function changeLoadStatus(loadId: string, to: LoadStatus): Promise<ActionResult> {
  try {
    const user = await getCurrentUser();
    if (!user) throw new AuthError("You are signed out. Please sign in again.");
    const r = await db.$transaction((tx) => transitionLoad(tx, user, loadId, to));
    revalidateLoads();
    const msg: Partial<Record<LoadStatus, string>> = {
      AVAILABLE: `${r.loadNumber} unassigned and back on the board.`,
      AT_PICKUP: `${r.loadNumber} arrived at pickup.`,
      IN_TRANSIT: `${r.loadNumber} picked up — in transit.`,
      DELIVERED: `${r.loadNumber} delivered. Driver settlement created.`,
      INVOICED: `${r.loadNumber} invoiced.`,
      PAID: `${r.loadNumber} marked paid.`,
    };
    return { ok: true, message: msg[to] };
  } catch (e) {
    return fail(e);
  }
}

export type LoadHistoryEntry = { id: string; summary: string; action: string; userName: string; createdAt: Date };

/** Audit trail for one load (status changes, dispatch, settlement/invoice events). */
export async function getLoadHistory(loadId: string): Promise<LoadHistoryEntry[]> {
  await assertPermission("loads:view");
  const load = await db.load.findUnique({ where: { id: loadId }, select: { settlement: { select: { id: true } }, invoice: { select: { id: true } } } });
  const ids = [loadId, load?.settlement?.id, load?.invoice?.id].filter(Boolean) as string[];
  const rows = await db.auditLog.findMany({
    where: { entityId: { in: ids } },
    orderBy: { createdAt: "desc" },
    include: { user: { select: { name: true } } },
    take: 50,
  });
  return rows.map((r) => ({ id: r.id, summary: r.summary, action: r.action, userName: r.user?.name ?? "System", createdAt: r.createdAt }));
}
