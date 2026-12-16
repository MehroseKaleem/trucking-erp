"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { LoadStatus, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { AuthError, assertPermission, getCurrentUser } from "@/lib/auth";
import { dollarsToCents, formatMoney } from "@/lib/money";
import { fmtDate, fromDateTimeInput } from "@/lib/dates";
import { transitionLoad, WorkflowError } from "@/lib/load-workflow";
import { type ActionResult, RuleError, fail, invalid } from "@/lib/action-utils";
import { auditOverride, duplicateReason, guardDuplicate, type DuplicateHit } from "@/lib/duplicates";
import { allowedCodes } from "@/lib/lists";
import { fitWarnings, parseLength } from "@/lib/dimensions";
import { expiredPapers, paperProblemText } from "@/lib/papers";
import { hosWarning, loadTotalCents } from "@/lib/pay";
import { CHARGE_TYPES } from "@/lib/catalog";

export type { ActionResult };

function revalidateLoads() {
  for (const p of ["/loads", "/dispatch", "/dashboard", "/drivers", "/trucks", "/settlements", "/accounting", "/driver"]) revalidatePath(p);
  revalidatePath("/", "layout"); // sidebar badges
}

/** "fort worth" → "Fort Worth". Mixed case typed by a person ("McAllen") is kept. */
function titleCase(city: string): string {
  const c = city.trim().replace(/\s+/g, " ");
  if (c !== c.toLowerCase() && c !== c.toUpperCase()) return c; // keep "McAllen", "DeSoto"
  return c.toLowerCase().replace(/(^|[\s\-'.])([a-z])/g, (_, p, ch) => p + ch.toUpperCase());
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
  .refine((v) => !v || (dollarsToCents(v) >= 0 && dollarsToCents(v) <= 50_000_000), "Enter $0 to $500,000");
const optLength = z
  .string()
  .trim()
  .optional()
  .refine((v) => !v || Number.isFinite(parseLength(v)), "Use feet and inches, e.g. 8 ft 0 in, 8.5 ft or 96 in");


const stopSchema = z.object({
  type: z.enum(["PICKUP", "DELIVERY"]),
  facilityName: z.string().trim().max(200, "Too long").optional(),
  address: z.string().trim().max(500, "Too long").optional(),
  city: z.string().trim().min(1, "City is required").max(100),
  state: z.string().trim().length(2, "Use 2-letter state"),
  zip: z.string().trim().max(500, "Too long").optional(),
  // Only the first pickup date is required; other dates can be added later.
  appointmentDate: z.string().trim().optional().refine((v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), "Invalid date"),
  appointmentTime: z.string().trim().optional().refine((t) => !t || /^\d{2}:\d{2}(:\d{2})?$/.test(t), "Invalid time"),
  contactName: z.string().trim().max(500, "Too long").optional(),
  contactPhone: z.string().trim().max(500, "Too long").optional(),
});

const chargeSchema = z.object({
  type: z.enum(Object.keys(CHARGE_TYPES) as [keyof typeof CHARGE_TYPES, ...(keyof typeof CHARGE_TYPES)[]]),
  amount: z.string().trim().refine((v) => dollarsToCents(v) > 0 && dollarsToCents(v) <= 5_000_000, "Enter a positive amount"),
  note: z.string().trim().max(200).optional(),
});

const loadSchema = z
  .object({
    customerId: z.string().min(1, "Choose a broker or shipper"),
    brokerLoadNumber: z.string().trim().max(500, "Too long").optional(),
    rateConNumber: z.string().trim().max(500, "Too long").optional(),
    rateConAmount: optionalMoney,
    equipmentType: z.string().trim().min(1, "Choose equipment"),
    commodity: z.string().trim().max(200, "Too long").optional(),
    weightLbs: z.coerce.number().int("Whole pounds").positive("Weight must be positive").max(80000, "Max 80,000 lbs"),
    temperature: z.string().trim().max(500, "Too long").optional(),
    cargoLength: optLength,
    cargoWidth: optLength,
    cargoHeight: optLength,
    needsLiftgate: z.boolean().optional(),
    totalMiles: z.coerce.number().int("Whole miles").positive("Miles must be a positive number").max(10_000, "Max 10,000 miles"),
    loadedMiles: z.coerce.number().int("Whole miles").positive("Miles must be a positive number").max(10_000, "Max 10,000 miles"),
    rate: positiveMoney,
    charges: z.array(chargeSchema).max(20).optional(),
    notes: z.string().trim().max(500, "Too long").optional(),
    stops: z.array(stopSchema).min(2, "A load needs at least a pickup and a delivery").max(20, "Max 20 stops"),
    duplicateReason,
  })
  .superRefine((v, ctx) => {
    if (v.loadedMiles > v.totalMiles) ctx.addIssue({ code: "custom", path: ["loadedMiles"], message: "Loaded miles can't exceed total miles" });
    if (!v.stops[0]?.appointmentDate) ctx.addIssue({ code: "custom", path: ["stops", 0, "appointmentDate"], message: "First pickup date is required" });
    let prev: string | undefined;
    v.stops.forEach((s, i) => {
      // Same day as an earlier stop is fine; only an earlier day is an error.
      if (i > 0 && s.appointmentDate && prev && s.appointmentDate < prev) {
        ctx.addIssue({ code: "custom", path: ["stops", i, "appointmentDate"], message: "Can't be before the previous stop's date" });
      }
      if (s.appointmentDate) prev = s.appointmentDate;
    });
    if (v.stops[0]?.type !== "PICKUP") ctx.addIssue({ code: "custom", path: ["stops"], message: "The first stop must be a pickup" });
    if (v.stops[v.stops.length - 1]?.type !== "DELIVERY") ctx.addIssue({ code: "custom", path: ["stops"], message: "The last stop must be a delivery" });
  });

export type LoadInput = z.input<typeof loadSchema>;

function toLoadData(v: z.output<typeof loadSchema>) {
  const stops = v.stops.map((s, i) => ({
    sequence: i + 1,
    type: s.type,
    facilityName: s.facilityName || null,
    address: s.address || null,
    city: titleCase(s.city),
    state: s.state.toUpperCase(),
    zip: s.zip || null,
    appointmentAt: s.appointmentDate ? fromDateTimeInput(`${s.appointmentDate}T${s.appointmentTime?.slice(0, 5) || "00:00"}`) : null,
    hasTime: !!(s.appointmentDate && s.appointmentTime),
    contactName: s.contactName || null,
    contactPhone: s.contactPhone || null,
  }));
  const charges = (v.charges ?? []).map((c) => ({ type: c.type, amountCents: dollarsToCents(c.amount), note: c.note || null }));
  const dated = stops.filter((s) => s.appointmentAt);
  const lastDelivery = stops[stops.length - 1];
  return {
    load: {
      customerId: v.customerId,
      brokerLoadNumber: v.brokerLoadNumber || null,
      rateConNumber: v.rateConNumber || null,
      rateConAmountCents: v.rateConAmount ? dollarsToCents(v.rateConAmount) : null,
      equipmentType: v.equipmentType,
      commodity: v.commodity || null,
      weightLbs: v.weightLbs,
      temperature: v.equipmentType === "REEFER" ? v.temperature || null : null,
      cargoLengthIn: parseLength(v.cargoLength),
      cargoWidthIn: parseLength(v.cargoWidth),
      cargoHeightIn: parseLength(v.cargoHeight),
      needsLiftgate: !!v.needsLiftgate,
      totalMiles: v.totalMiles,
      loadedMiles: v.loadedMiles,
      rateCents: dollarsToCents(v.rate),
      extrasCents: charges.reduce((s, c) => s + c.amountCents, 0),
      fuelAdvanceCents: 0,
      notes: v.notes || null,
      pickupDate: dated[0]!.appointmentAt!,
      deliveryDate: lastDelivery.appointmentAt,
    },
    stops,
    charges,
  };
}

async function nextLoadNumber(): Promise<string> {
  const rows = await db.load.findMany({ select: { loadNumber: true } });
  const max = rows.reduce((m, r) => Math.max(m, /^LD-\d+$/.test(r.loadNumber) ? parseInt(r.loadNumber.slice(3), 10) : 0), 9000);
  return `LD-${max + 1}`;
}

/**
 * Same load already saved? Same broker load # / rate con # / load number (or an older trip number),
 * or same broker + pickup day + pickup city + delivery city + rate.
 */
async function findDuplicateLoad(data: ReturnType<typeof toLoadData>, excludeId?: string): Promise<DuplicateHit | null> {
  const not = excludeId ? { id: { not: excludeId } } : {};
  const nums = [data.load.brokerLoadNumber, data.load.rateConNumber].filter(Boolean) as string[];
  if (nums.length) {
    const hit = await db.load.findFirst({
      where: {
        ...not, status: { not: "CANCELLED" },
        OR: [
          ...nums.map((n) => ({ loadNumber: { equals: n, mode: "insensitive" as const } })),
          ...nums.map((n) => ({ oldLoadNumbers: { has: n } })),
          ...(data.load.brokerLoadNumber ? [{ brokerLoadNumber: { equals: data.load.brokerLoadNumber, mode: "insensitive" as const }, customerId: data.load.customerId }] : []),
          ...(data.load.rateConNumber ? [{ rateConNumber: { equals: data.load.rateConNumber, mode: "insensitive" as const } }] : []),
        ],
      },
      select: { id: true, loadNumber: true, brokerLoadNumber: true, rateConNumber: true },
    });
    if (hit) return { message: `${hit.loadNumber} already has this load / rate con number (${[hit.brokerLoadNumber, hit.rateConNumber].filter(Boolean).join(", ")}).`, href: `/loads?open=${hit.id}`, entityType: "Load", entityId: hit.id };
  }
  const p = data.stops[0];
  const d = data.stops[data.stops.length - 1];
  const day = data.load.pickupDate;
  const from = new Date(day.getTime() - 12 * 3600000);
  const to = new Date(day.getTime() + 36 * 3600000);
  const same = await db.load.findMany({
    where: { ...not, status: { not: "CANCELLED" }, customerId: data.load.customerId, rateCents: data.load.rateCents, pickupDate: { gte: from, lt: to } },
    select: { id: true, loadNumber: true, pickupDate: true, stops: { orderBy: { sequence: "asc" }, select: { city: true, state: true } } },
  });
  const hit = same.find((l) => fmtDate(l.pickupDate) === fmtDate(day) && l.stops[0]?.city.toLowerCase() === p.city.toLowerCase() && l.stops.at(-1)?.city.toLowerCase() === d.city.toLowerCase());
  if (hit) {
    return {
      message: `${hit.loadNumber} is the same broker, pickup date (${fmtDate(hit.pickupDate)}), ${p.city} → ${d.city} and rate ${formatMoney(data.load.rateCents)}.`,
      href: `/loads?open=${hit.id}`, entityType: "Load", entityId: hit.id,
    };
  }
  return null;
}

// ───────────────────────── Actions ─────────────────────────

export async function createLoad(input: LoadInput): Promise<ActionResult<{ id: string; loadNumber: string }>> {
  try {
    const user = await assertPermission("loads:edit");
    const parsed = loadSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    if (!(await allowedCodes("EQUIPMENT_TYPE")).has(parsed.data.equipmentType)) return { ok: false, error: "Choose equipment from the list.", fieldErrors: { equipmentType: "Choose from the list" } };
    const data = toLoadData(parsed.data);
    const hit = await findDuplicateLoad(data);
    const reason = guardDuplicate(hit, parsed.data.duplicateReason);

    // Retry if two people create a load at the same moment and collide on the number.
    for (let attempt = 0; attempt < 3; attempt++) {
      const loadNumber = await nextLoadNumber();
      try {
        const created = await db.$transaction(async (tx) => {
          const row = await tx.load.create({
            data: {
              ...data.load, loadNumber, status: "AVAILABLE",
              // A dispatcher's own loads stay theirs.
              dispatcherId: user.dispatcherId ?? null,
              stops: { create: data.stops }, charges: { create: data.charges },
            },
          });
          await audit(tx, { userId: user.id, action: "LOAD_CREATED", entityType: "Load", entityId: row.id, summary: `${loadNumber} created` });
          await auditOverride(tx, user, reason, { entityType: "Load", entityId: row.id, label: loadNumber }, hit);
          return row;
        });
        revalidateLoads();
        const noDelivery = !data.stops[data.stops.length - 1].appointmentAt;
        return { ok: true, data: { id: created.id, loadNumber }, message: `${loadNumber} booked and ready to dispatch.${noDelivery ? " Reminder: add the delivery date when you have it." : ""}` };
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
    if (!parsed.success) return invalid(parsed.error);
    const existing = await db.load.findUnique({ where: { id }, include: { settlement: true, payLines: { select: { id: true } } } });
    if (!existing) return { ok: false, error: "Load not found." };
    if (user.role === "DISPATCHER" && user.dispatcherId && existing.dispatcherId && existing.dispatcherId !== user.dispatcherId) {
      return { ok: false, error: "This load belongs to another dispatcher." };
    }
    if (!(await allowedCodes("EQUIPMENT_TYPE", existing.equipmentType)).has(parsed.data.equipmentType)) return { ok: false, error: "Choose equipment from the list." };
    const data = toLoadData(parsed.data);
    // Once a load is on a pay statement, its money can't change (only dates / stops / notes).
    const locked = existing.payLines.length > 0 || existing.status === "PAID";
    if (locked && (data.load.rateCents !== existing.rateCents || data.load.extrasCents !== existing.extrasCents)) {
      return { ok: false, error: `${existing.loadNumber} is already on a pay statement or paid, so its rate and extra pay can't change.` };
    }
    const hit = await findDuplicateLoad(data, id);
    const reason = guardDuplicate(hit, parsed.data.duplicateReason);
    await db.$transaction(async (tx) => {
      await tx.stop.deleteMany({ where: { loadId: id } });
      await tx.loadCharge.deleteMany({ where: { loadId: id } });
      await tx.load.update({ where: { id }, data: { ...data.load, stops: { create: data.stops }, charges: { create: data.charges } } });
      // A due (unpaid) settlement follows the load's new total.
      if (existing.settlement && existing.settlement.status === "DUE" && !existing.settlement.statementId && existing.settlement.payMethod === "PERCENT_GROSS") {
        const gross = Math.round((loadTotalCents(data.load) * existing.settlement.payRate) / 10000);
        await tx.settlement.update({ where: { id: existing.settlement.id }, data: { grossCents: gross, netCents: gross, advanceCents: 0 } });
      }
      await audit(tx, { userId: user.id, action: "LOAD_UPDATED", entityType: "Load", entityId: id, summary: `${existing.loadNumber} updated` });
      await auditOverride(tx, user, reason, { entityType: "Load", entityId: id, label: existing.loadNumber }, hit);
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
      await audit(tx, { userId: user.id, action: "LOAD_DELETED", entityType: "Load", entityId: id, summary: `${load.loadNumber} deleted for good` });
    });
    revalidateLoads();
    return { ok: true, message: `${load.loadNumber} deleted.` };
  } catch (e) {
    return fail(e);
  }
}

// ───────────────────────── Dispatch ─────────────────────────

const dispatchSchema = z.object({
  loadId: z.string().min(1),
  driverId: z.string().min(1, "Choose a driver"),
  truckId: z.string().optional(),
  trailerId: z.string().optional(),
});

export type DispatchCheck = { papers: string[]; fit: string[]; hos: string | null; policy: "WARN" | "BLOCK" };

async function runDispatchChecks(tx: Prisma.TransactionClient | typeof db, v: z.output<typeof dispatchSchema>): Promise<DispatchCheck> {
  const [company, load, driver] = await Promise.all([
    tx.company.findFirst({ select: { expiredPaperPolicy: true, hosEnabled: true, hosMaxHours: true, hosPlanningMph: true } }),
    tx.load.findUnique({ where: { id: v.loadId } }),
    tx.driver.findUnique({ where: { id: v.driverId }, select: { truckId: true, hosHoursLeft: true } }),
  ]);
  const truckId = v.truckId || driver?.truckId || null;
  const truck = truckId ? await tx.truck.findUnique({ where: { id: truckId }, include: { equipment: true } }) : null;
  const papers = (await expiredPapers(tx, { driverId: v.driverId, truckId, trailerId: v.trailerId || null })).map(paperProblemText);
  const fit = load && truck ? fitWarnings(truck.unitNumber, truck, load) : [];
  const hos = company?.hosEnabled !== false && load && driver
    ? hosWarning(Number(driver.hosHoursLeft), load.totalMiles, { planningMph: company?.hosPlanningMph ?? 55, maxHours: company?.hosMaxHours ?? 11 })
    : null;
  return { papers, fit, hos, policy: company?.expiredPaperPolicy === "BLOCK" ? "BLOCK" : "WARN" };
}

/** Warnings shown in the dispatch dialog before confirming: expired papers, load fit, hours of service. */
export async function checkDispatch(input: z.input<typeof dispatchSchema>): Promise<ActionResult<DispatchCheck>> {
  try {
    await assertPermission("dispatch");
    const v = dispatchSchema.parse(input);
    return { ok: true, data: await runDispatchChecks(db, v) };
  } catch (e) {
    return fail(e);
  }
}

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

      // Expired papers: the Admin's setting decides "warn only" or "block".
      const checks = await runDispatchChecks(tx, { ...v, truckId });
      if (checks.policy === "BLOCK" && checks.papers.length) {
        throw new WorkflowError(`Can't dispatch until the new paper is uploaded — ${checks.papers.join("; ")}.`);
      }

      const lu = await tx.load.updateMany({
        where: { id: load.id, status: "AVAILABLE" },
        data: {
          status: "BOOKED",
          holding: false,
          driverId: driver.id,
          truckId: truck.id,
          trailerId: v.trailerId || null,
          dispatcherId: load.dispatcherId ?? user.dispatcherId ?? truck.dispatcherId ?? null,
          lockedPayMethod: driver.payMethod,
          lockedPayRate: driver.payRate,
          dispatchedAt: new Date(),
        },
      });
      const du = await tx.driver.updateMany({ where: { id: driver.id, status: "AVAILABLE" }, data: { status: "ON_LOAD" } });
      if (lu.count !== 1 || du.count !== 1) throw new WorkflowError("This load or driver was just dispatched by someone else. Refresh and try again.");
      if (v.trailerId) await tx.trailer.update({ where: { id: v.trailerId }, data: { status: "IN_USE" } });

      const warned = [...checks.papers, ...checks.fit];
      await audit(tx, {
        userId: user.id,
        action: "LOAD_DISPATCHED",
        entityType: "Load",
        entityId: load.id,
        summary: `${load.loadNumber} dispatched to ${driver.name} (Unit ${truck.unitNumber})${warned.length ? ` — dispatched with warnings: ${warned.join("; ")}` : ""}`,
        details: { driverId: driver.id, truckId: truck.id, payMethod: driver.payMethod, payRate: driver.payRate, warnings: warned },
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
    if (to === "INVOICED") throw new RuleError("Create the invoice in Accounting & AR, with its recipient, number and amount.");
    const r = await db.$transaction((tx) => transitionLoad(tx, user, loadId, to));
    revalidateLoads();
    const msg: Partial<Record<LoadStatus, string>> = {
      AVAILABLE: `${r.loadNumber} unassigned — it is in the holding area (Loads → Holding area) until it is put back.`,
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

/** Holding area: a load with nobody assigned waits here with its rate con until it is put back or deleted. */
export async function setHolding(loadId: string, hold: boolean): Promise<ActionResult> {
  try {
    const user = await assertPermission("loads:edit");
    const msg = await db.$transaction(async (tx) => {
      const load = await tx.load.findUniqueOrThrow({ where: { id: loadId } });
      if (hold && load.status === "BOOKED") await transitionLoad(tx, user, loadId, "AVAILABLE");
      else if (hold && load.status !== "AVAILABLE") throw new RuleError(`${load.loadNumber} is already moving and can't go to the holding area.`);
      await tx.load.update({ where: { id: loadId }, data: { holding: hold, ...(hold ? { dispatcherId: null } : {}) } });
      await audit(tx, { userId: user.id, action: "LOAD_HELD", entityType: "Load", entityId: loadId, summary: hold ? `${load.loadNumber} moved to the holding area` : `${load.loadNumber} put back on the board` });
      return hold ? `${load.loadNumber} moved to the holding area.` : `${load.loadNumber} is back on the board.`;
    });
    revalidateLoads();
    return { ok: true, message: msg };
  } catch (e) {
    return fail(e);
  }
}

const moveSchema = z.object({ loadId: z.string().min(1), driverId: z.string().min(1, "Pick the driver by hand"), confirm: z.literal(true, "Tick “Yes, change it” to confirm") });

/** Move a delivered load's pay to another driver. Needs the person picked by hand and "Yes, change it". */
export async function moveLoadToDriver(input: z.input<typeof moveSchema>): Promise<ActionResult> {
  try {
    const user = await assertPermission("settlements:create");
    const parsed = moveSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    const msg = await db.$transaction(async (tx) => {
      const load = await tx.load.findUniqueOrThrow({ where: { id: v.loadId }, include: { settlement: true, driver: { select: { name: true } } } });
      const to = await tx.driver.findUniqueOrThrow({ where: { id: v.driverId } });
      if (load.settlement?.status === "PAID" || load.settlement?.statementId) throw new RuleError(`${load.loadNumber} is already on a pay statement. Cancel that statement first.`);
      if (["BOOKED", "AT_PICKUP", "IN_TRANSIT"].includes(load.status)) throw new RuleError(`${load.loadNumber} is still moving — unassign it on the Dispatch Board instead.`);
      await tx.load.update({ where: { id: load.id }, data: { driverId: to.id, lockedPayMethod: to.payMethod, lockedPayRate: to.payRate } });
      if (load.settlement) {
        const gross = to.payMethod === "PERCENT_GROSS" ? Math.round((loadTotalCents(load) * to.payRate) / 10000) : load.settlement.grossCents;
        await tx.settlement.update({ where: { id: load.settlement.id }, data: { driverId: to.id, payMethod: to.payMethod, payRate: to.payRate, grossCents: gross, netCents: gross, advanceCents: 0 } });
      }
      await audit(tx, { userId: user.id, action: "LOAD_MOVED", entityType: "Load", entityId: load.id, summary: `${load.loadNumber} moved from ${load.driver?.name ?? "nobody"} to ${to.name}` });
      return `${load.loadNumber} now pays ${to.name}.`;
    });
    revalidateLoads();
    return { ok: true, message: msg };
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
