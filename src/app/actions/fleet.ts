"use server";

import { z } from "zod";
import type { PayMethod, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission } from "@/lib/auth";
import { fromDateInput } from "@/lib/dates";
import { dollarsToCents } from "@/lib/money";
import {
  type ActionResult, RuleError, dateStr, fail, invalid, optDateStr, optText, pctToBps, reqText, revalidateAll,
} from "@/lib/action-utils";
import { auditOverride, duplicateReason, guardDuplicate, type DuplicateHit } from "@/lib/duplicates";
import { allowedCodes } from "@/lib/lists";
import { parseLength } from "@/lib/dimensions";

const optLength = z.string().trim().optional().refine((v) => !v || Number.isFinite(parseLength(v)), "Use feet and inches, e.g. 26 ft 2 in, 26.17 ft or 314 in");
const optInt = (max: number) => z.string().trim().optional().refine((v) => !v || (/^\d+$/.test(v.replace(/,/g, "")) && Number(v.replace(/,/g, "")) <= max), "Whole number").transform((v) => (v ? Number(v.replace(/,/g, "")) : null));

/** Same truck / trailer already saved? Same unit number, VIN or license plate. */
async function findDuplicateUnit(kind: "truck" | "trailer", v: { unitNumber: string; vin: string | null; plate: string | null }, excludeId: string | null): Promise<DuplicateHit | null> {
  const or = [
    { unitNumber: { equals: v.unitNumber, mode: "insensitive" as const } },
    ...(v.vin ? [{ vin: { equals: v.vin, mode: "insensitive" as const } }] : []),
    ...(v.plate ? [{ plate: { equals: v.plate, mode: "insensitive" as const } }] : []),
  ];
  const not = excludeId ? { id: { not: excludeId } } : {};
  const hit = kind === "truck"
    ? await db.truck.findFirst({ where: { ...not, OR: or }, select: { id: true, unitNumber: true, vin: true, plate: true } })
    : await db.trailer.findFirst({ where: { ...not, OR: or }, select: { id: true, unitNumber: true, vin: true, plate: true } });
  if (!hit) return null;
  const why = hit.unitNumber.toLowerCase() === v.unitNumber.toLowerCase() ? "unit number" : v.vin && hit.vin?.toLowerCase() === v.vin.toLowerCase() ? "VIN" : "license plate";
  return { message: `${kind === "truck" ? `Unit ${hit.unitNumber}` : `Trailer ${hit.unitNumber}`} already has the same ${why}.`, href: `/${kind}s?open=${hit.id}`, entityType: kind === "truck" ? "Truck" : "Trailer", entityId: hit.id };
}

type Tx = Prisma.TransactionClient;

const ACTIVE_LOAD = { in: ["BOOKED", "AT_PICKUP", "IN_TRANSIT"] as ("BOOKED" | "AT_PICKUP" | "IN_TRANSIT")[] };

/** Pay rate as typed in the form → stored integer (cents per mile, bps, or cents). */
function payRateToInt(method: PayMethod, v: string): number {
  return method === "PERCENT_GROSS" ? pctToBps(v) : dollarsToCents(v);
}

/** Give `truckId` to `driverId`, taking it away from whoever had it. */
async function assignTruck(tx: Tx, driverId: string, truckId: string | null) {
  if (truckId) await tx.driver.updateMany({ where: { truckId, id: { not: driverId } }, data: { truckId: null } });
  await tx.driver.update({ where: { id: driverId }, data: { truckId } });
}

// ───────────────────────────── Drivers ─────────────────────────────

const driverSchema = z
  .object({
    name: reqText("Full legal name"),
    phone: reqText("Phone number"),
    email: z.string().trim().optional().refine((v) => !v || z.email().safeParse(v).success, "Invalid email").transform((v) => v || null),
    // Everyone at Premier is a 1099 contractor; "W-2 Company Driver" can no longer be picked.
    taxClass: z.literal("C1099", "Drivers are 1099 contractors"),
    payMethod: z.enum(["PER_LOADED_MILE", "PER_TOTAL_MILE", "PERCENT_GROSS", "FLAT_PER_LOAD"]),
    payRate: z.string().trim(),
    status: z.enum(["AVAILABLE", "OFF_DUTY", "ON_LOAD"]),
    homeTerminal: optText,
    currentLocation: optText,
    hosHoursLeft: z.coerce.number().min(0, "0–14 hours").max(14, "0–14 hours").optional(),
    safetyRating: z.string().trim().default("EXCELLENT"),
    cdlNumber: reqText("CDL number"),
    cdlState: z.string().trim().length(2, "Use 2-letter state").transform((s) => s.toUpperCase()),
    cdlExpiry: dateStr("CDL expiration"),
    medicalExpiry: dateStr("Medical card expiration"),
    hireDate: optDateStr,
    truckId: optText,
    dqMvr: z.boolean(),
    dqDrugTest: z.boolean(),
    dqClearinghouse: z.boolean(),
    dqRoadTest: z.boolean(),
    dqTaxForm: z.boolean(),
    address: optText,
    emergencyName: optText,
    emergencyPhone: optText,
    taxId: optText,
    paymentMethod: optText,
    notes: optText,
    employmentStatus: z.enum(["ACTIVE", "TERMINATED", "RESIGNED"]).default("ACTIVE"),
    endDate: optDateStr,
    active: z.boolean().default(true),
    duplicateReason,
  })
  .superRefine((v, ctx) => {
    const n = Number(v.payRate);
    const bad =
      !Number.isFinite(n) || n <= 0 ||
      (v.payMethod === "PERCENT_GROSS" && n > 100) ||
      ((v.payMethod === "PER_LOADED_MILE" || v.payMethod === "PER_TOTAL_MILE") && n > 10) ||
      (v.payMethod === "FLAT_PER_LOAD" && n > 20_000);
    if (bad) {
      ctx.addIssue({
        code: "custom",
        path: ["payRate"],
        message: v.payMethod === "PERCENT_GROSS" ? "Enter a percent between 0 and 100" : v.payMethod === "FLAT_PER_LOAD" ? "Enter a positive dollar amount" : "Enter a positive $/mile (e.g. 0.65)",
      });
    }
  });

export type DriverInput = z.input<typeof driverSchema>;

function driverData(v: z.output<typeof driverSchema>) {
  return {
    name: v.name, phone: v.phone, email: v.email, taxClass: v.taxClass, payMethod: v.payMethod,
    payRate: payRateToInt(v.payMethod, v.payRate), homeTerminal: v.homeTerminal, currentLocation: v.currentLocation,
    ...(v.hosHoursLeft != null ? { hosHoursLeft: v.hosHoursLeft } : {}), safetyRating: v.safetyRating, cdlNumber: v.cdlNumber, cdlState: v.cdlState,
    cdlExpiry: fromDateInput(v.cdlExpiry), medicalExpiry: fromDateInput(v.medicalExpiry),
    hireDate: v.hireDate ? fromDateInput(v.hireDate) : null,
    dqMvr: v.dqMvr, dqDrugTest: v.dqDrugTest, dqClearinghouse: v.dqClearinghouse, dqRoadTest: v.dqRoadTest, dqTaxForm: v.dqTaxForm,
    address: v.address, emergencyName: v.emergencyName, emergencyPhone: v.emergencyPhone, taxId: v.taxId, paymentMethod: v.paymentMethod, notes: v.notes,
    employmentStatus: v.employmentStatus, endDate: v.endDate ? fromDateInput(v.endDate) : null,
    // Leaving the company archives the record.
    active: v.employmentStatus === "ACTIVE" ? v.active : false,
  };
}

export async function saveDriver(id: string | null, input: DriverInput): Promise<ActionResult> {
  try {
    const user = await assertPermission("drivers:edit");
    const parsed = driverSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    if (v.employmentStatus !== "ACTIVE" && !v.endDate) return { ok: false, error: "Enter the date they left.", fieldErrors: { endDate: "Required when terminated or resigned" } };

    // Same person already saved? Same CDL number, email or phone.
    const digits = v.phone.replace(/\D/g, "");
    const others = await db.driver.findMany({ where: id ? { id: { not: id } } : {}, select: { id: true, name: true, cdlNumber: true, email: true, phone: true } });
    const same = others.find((o) => o.cdlNumber.toLowerCase() === v.cdlNumber.toLowerCase() || (v.email && o.email?.toLowerCase() === v.email.toLowerCase()) || (digits.length >= 7 && o.phone.replace(/\D/g, "") === digits));
    const hit: DuplicateHit | null = same ? { message: `${same.name} already has the same ${same.cdlNumber.toLowerCase() === v.cdlNumber.toLowerCase() ? "CDL number" : v.email && same.email?.toLowerCase() === v.email.toLowerCase() ? "email" : "phone"}.`, href: `/drivers?open=${same.id}`, entityType: "Driver", entityId: same.id } : null;
    const reason = guardDuplicate(hit, v.duplicateReason);

    await db.$transaction(async (tx) => {
      if (id) {
        const existing = await tx.driver.findUniqueOrThrow({ where: { id } });
        const activeLoad = await tx.load.findFirst({ where: { driverId: id, status: ACTIVE_LOAD }, select: { loadNumber: true } });
        // ON_LOAD is set by dispatch/delivery only.
        let status = existing.status;
        if (activeLoad) {
          if (v.status !== "ON_LOAD") throw new RuleError(`${existing.name} is on ${activeLoad.loadNumber}. Status changes when the load is delivered or unassigned.`);
          if (!v.active) throw new RuleError(`${existing.name} is on ${activeLoad.loadNumber} and can't be deactivated.`);
        } else {
          if (v.status === "ON_LOAD") throw new RuleError("On load is set automatically by dispatch. Choose Available or Off duty.");
          status = v.status;
        }
        await tx.driver.update({ where: { id }, data: { ...driverData(v), status } });
        if (v.truckId !== existing.truckId) await assignTruck(tx, id, v.truckId);

        const changes: string[] = [];
        if (existing.payMethod !== v.payMethod || existing.payRate !== payRateToInt(v.payMethod, v.payRate)) changes.push("pay rate");
        if (existing.status !== status) changes.push(`status → ${status}`);
        await audit(tx, {
          userId: user.id, action: "DRIVER_UPDATED", entityType: "Driver", entityId: id,
          summary: `${v.name} updated${changes.length ? ` (${changes.join(", ")})` : ""}`,
          details: { before: { payMethod: existing.payMethod, payRate: existing.payRate, status: existing.status } },
        });
        await auditOverride(tx, user, reason, { entityType: "Driver", entityId: id, label: v.name }, hit);
      } else {
        if (v.status === "ON_LOAD") throw new RuleError("New drivers start as Available or Off duty.");
        const created = await tx.driver.create({ data: { ...driverData(v), status: v.status } });
        if (v.truckId) await assignTruck(tx, created.id, v.truckId);
        await audit(tx, { userId: user.id, action: "DRIVER_CREATED", entityType: "Driver", entityId: created.id, summary: `${v.name} onboarded` });
        await auditOverride(tx, user, reason, { entityType: "Driver", entityId: created.id, label: v.name }, hit);
      }
    });
    revalidateAll();
    return { ok: true, message: id ? `${v.name} updated.` : `${v.name} onboarded.` };
  } catch (e) {
    return fail(e);
  }
}

// ───────────────────────────── Dispatchers ─────────────────────────────

const dispatcherSchema = z
  .object({
    name: reqText("Dispatcher name"),
    email: z.email("Invalid email"),
    phone: optText,
    commissionType: z.enum(["PERCENT_GROSS", "FLAT_PER_LOAD"]),
    commissionRate: z.string().trim(),
    truckIds: z.array(z.string()),
    address: optText,
    emergencyName: optText,
    emergencyPhone: optText,
    taxId: optText,
    paymentMethod: optText,
    startDate: optDateStr,
    notes: optText,
    employmentStatus: z.enum(["ACTIVE", "TERMINATED", "RESIGNED"]).default("ACTIVE"),
    endDate: optDateStr,
    active: z.boolean().default(true),
  })
  .superRefine((v, ctx) => {
    const n = Number(v.commissionRate);
    if (!Number.isFinite(n) || n < 0 || (v.commissionType === "PERCENT_GROSS" && n > 100) || (v.commissionType === "FLAT_PER_LOAD" && n > 10_000)) {
      ctx.addIssue({ code: "custom", path: ["commissionRate"], message: v.commissionType === "PERCENT_GROSS" ? "Enter a percent between 0 and 100" : "Enter a dollar amount" });
    }
  });

export type DispatcherInput = z.input<typeof dispatcherSchema>;

export async function saveDispatcher(id: string | null, input: DispatcherInput): Promise<ActionResult> {
  try {
    const user = await assertPermission("dispatchers:edit");
    const parsed = dispatcherSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    const data = {
      name: v.name, email: v.email.toLowerCase(), phone: v.phone, commissionType: v.commissionType, active: v.employmentStatus === "ACTIVE" ? v.active : false,
      address: v.address, emergencyName: v.emergencyName, emergencyPhone: v.emergencyPhone, taxId: v.taxId, paymentMethod: v.paymentMethod,
      startDate: v.startDate ? fromDateInput(v.startDate) : null, notes: v.notes, employmentStatus: v.employmentStatus, endDate: v.endDate ? fromDateInput(v.endDate) : null,
      commissionRate: v.commissionType === "PERCENT_GROSS" ? pctToBps(v.commissionRate) : dollarsToCents(v.commissionRate),
    };
    await db.$transaction(async (tx) => {
      const row = id ? await tx.dispatcher.update({ where: { id }, data }) : await tx.dispatcher.create({ data });
      await tx.truck.updateMany({ where: { dispatcherId: row.id, id: { notIn: v.truckIds } }, data: { dispatcherId: null } });
      if (v.truckIds.length) await tx.truck.updateMany({ where: { id: { in: v.truckIds } }, data: { dispatcherId: row.id } });
      await audit(tx, {
        userId: user.id, action: id ? "DISPATCHER_UPDATED" : "DISPATCHER_CREATED", entityType: "Dispatcher", entityId: row.id,
        summary: `${v.name} ${id ? "updated" : "added"}`,
      });
    });
    revalidateAll();
    return { ok: true, message: id ? `${v.name} updated.` : `${v.name} added.` };
  } catch (e) {
    return fail(e);
  }
}

// ───────────────────────────── Trucks ─────────────────────────────

const truckSchema = z.object({
  unitNumber: reqText("Unit number"),
  make: reqText("Make"),
  model: reqText("Model"),
  year: z.string().trim().optional().refine((v) => !v || (/^\d{4}$/.test(v) && +v >= 1980 && +v <= 2030), "Enter a 4-digit year").transform((v) => (v ? Number(v) : null)),
  vin: z.string().trim().toUpperCase().regex(/^[A-HJ-NPR-Z0-9]{17}$/, "VIN must be 17 characters (no I, O or Q)"),
  plate: optText,
  plateState: z.string().trim().optional().transform((v) => (v ? v.toUpperCase() : null)),
  truckType: z.string().trim().min(1, "Choose the truck type"),
  cabType: z.string().trim().default("Sleeper"),
  insideLength: optLength, insideWidth: optLength, insideHeight: optLength,
  rearDoorWidth: optLength, rearDoorHeight: optLength, sideDoorWidth: optLength, sideDoorHeight: optLength,
  deckHeight: optLength, liftgateWidth: optLength, liftgateDepth: optLength,
  liftgateCapacityLbs: optInt(20000), maxPayloadLbs: optInt(80000),
  equipment: z.array(z.object({ item: z.string().min(1), count: z.coerce.number().int().min(0).max(999) })).default([]),
  duplicateReason,
  ownership: z.enum(["OWNED", "FINANCED", "LEASED"]),
  odometer: z.coerce.number().int("Whole miles").min(0, "Can't be negative").max(5_000_000, "Check the odometer"),
  mpg: z.coerce.number().min(0).max(20, "Check MPG"),
  status: z.enum(["AVAILABLE", "IN_TRANSIT", "MAINTENANCE", "INACTIVE"]),
  driverId: optText,
  dispatcherId: optText,
  dotInspectionExpiry: optDateStr,
  registrationExpiry: optDateStr,
});
export type TruckInput = z.input<typeof truckSchema>;

export async function saveTruck(id: string | null, input: TruckInput): Promise<ActionResult> {
  try {
    const user = await assertPermission("fleet:edit");
    const parsed = truckSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    const current = id ? await db.truck.findUnique({ where: { id }, select: { truckType: true } }) : null;
    if (!(await allowedCodes("TRUCK_TYPE", current?.truckType)).has(v.truckType)) return { ok: false, error: "Choose a truck type from the list.", fieldErrors: { truckType: "Choose from the list" } };
    const hit = await findDuplicateUnit("truck", { unitNumber: v.unitNumber, vin: v.vin, plate: v.plate }, id);
    const reason = guardDuplicate(hit, v.duplicateReason);
    const box = v.truckType !== "TRACTOR";
    const len = (x?: string) => (box ? parseLength(x) : null);

    await db.$transaction(async (tx) => {
      const activeLoad = id ? await tx.load.findFirst({ where: { truckId: id, status: ACTIVE_LOAD }, select: { loadNumber: true, status: true } }) : null;
      let status = v.status;
      if (activeLoad) {
        if (v.status === "MAINTENANCE" || v.status === "INACTIVE") throw new RuleError(`Unit ${v.unitNumber} is on ${activeLoad.loadNumber}. Deliver or unassign it before sending it to the shop.`);
      } else if (v.status === "IN_TRANSIT") {
        status = "AVAILABLE"; // In transit is set by the load pipeline
      }
      const data = {
        unitNumber: v.unitNumber, make: v.make, model: v.model, year: v.year, vin: v.vin, plate: v.plate, plateState: v.plateState,
        truckType: v.truckType, cabType: box ? "—" : v.cabType, ownership: v.ownership, odometer: v.odometer, mpgTenths: Math.round(v.mpg * 10), status,
        insideLengthIn: len(v.insideLength), insideWidthIn: len(v.insideWidth), insideHeightIn: len(v.insideHeight),
        rearDoorWidthIn: len(v.rearDoorWidth), rearDoorHeightIn: len(v.rearDoorHeight), sideDoorWidthIn: len(v.sideDoorWidth), sideDoorHeightIn: len(v.sideDoorHeight),
        deckHeightIn: len(v.deckHeight), liftgateWidthIn: len(v.liftgateWidth), liftgateDepthIn: len(v.liftgateDepth),
        liftgateCapacityLbs: box ? v.liftgateCapacityLbs : null, maxPayloadLbs: box ? v.maxPayloadLbs : null,
        dispatcherId: v.dispatcherId,
        dotInspectionExpiry: v.dotInspectionExpiry ? fromDateInput(v.dotInspectionExpiry) : null,
        registrationExpiry: v.registrationExpiry ? fromDateInput(v.registrationExpiry) : null,
      };
      const row = id ? await tx.truck.update({ where: { id }, data }) : await tx.truck.create({ data });
      // Equipment carried inside, with a count for each item.
      await tx.truckEquipment.deleteMany({ where: { truckId: row.id } });
      const items = v.equipment.filter((e) => e.count > 0);
      if (items.length) await tx.truckEquipment.createMany({ data: items.map((e) => ({ truckId: row.id, item: e.item, count: e.count })) });

      // Driver assignment lives on Driver.truckId (one truck per driver)
      const current = await tx.driver.findFirst({ where: { truckId: row.id }, select: { id: true } });
      if ((current?.id ?? null) !== v.driverId) {
        if (current) await tx.driver.update({ where: { id: current.id }, data: { truckId: null } });
        if (v.driverId) await tx.driver.update({ where: { id: v.driverId }, data: { truckId: row.id } });
      }
      await audit(tx, {
        userId: user.id, action: id ? "TRUCK_UPDATED" : "TRUCK_CREATED", entityType: "Truck", entityId: row.id,
        summary: `Unit ${v.unitNumber} ${id ? "updated" : "registered"}`,
      });
      await auditOverride(tx, user, reason, { entityType: "Truck", entityId: row.id, label: v.unitNumber }, hit);
    });
    revalidateAll();
    return { ok: true, message: id ? `Unit ${v.unitNumber} updated.` : `Unit ${v.unitNumber} registered.` };
  } catch (e) {
    return fail(e);
  }
}

// ───────────────────────────── Trailers ─────────────────────────────

const trailerSchema = z.object({
  unitNumber: reqText("Unit number"),
  type: z.string().trim().min(1, "Choose the trailer type"),
  reeferMake: optText,
  reeferModel: optText,
  reeferSerial: optText,
  reeferEngineHours: optInt(200000),
  reeferServiceEveryHours: optInt(20000),
  reeferLastServiceHours: optInt(200000),
  duplicateReason,
  lengthFt: z.coerce.number().int().min(20, "20–57 ft").max(57, "20–57 ft"),
  make: optText,
  year: z.string().trim().optional().refine((v) => !v || /^\d{4}$/.test(v), "Enter a 4-digit year").transform((v) => (v ? Number(v) : null)),
  vin: z.string().trim().toUpperCase().optional().refine((v) => !v || /^[A-HJ-NPR-Z0-9]{17}$/.test(v), "VIN must be 17 characters").transform((v) => v || null),
  plate: optText,
  plateState: z.string().trim().optional().transform((v) => (v ? v.toUpperCase() : null)),
  ownership: z.enum(["OWNED", "FINANCED", "LEASED"]),
  status: z.enum(["AVAILABLE", "IN_USE", "MAINTENANCE", "INACTIVE"]),
  dotInspectionExpiry: optDateStr,
  registrationExpiry: optDateStr,
});
export type TrailerInput = z.input<typeof trailerSchema>;

export async function saveTrailer(id: string | null, input: TrailerInput): Promise<ActionResult> {
  try {
    const user = await assertPermission("fleet:edit");
    const parsed = trailerSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const { duplicateReason: why, ...v } = parsed.data;
    const current = id ? await db.trailer.findUnique({ where: { id }, select: { type: true } }) : null;
    if (!(await allowedCodes("TRAILER_TYPE", current?.type)).has(v.type)) return { ok: false, error: "Choose a trailer type from the list.", fieldErrors: { type: "Choose from the list" } };
    const hit = await findDuplicateUnit("trailer", { unitNumber: v.unitNumber, vin: v.vin, plate: v.plate }, id);
    const reason = guardDuplicate(hit, why);
    const data = {
      ...v,
      dotInspectionExpiry: v.dotInspectionExpiry ? fromDateInput(v.dotInspectionExpiry) : null,
      registrationExpiry: v.registrationExpiry ? fromDateInput(v.registrationExpiry) : null,
    };
    await db.$transaction(async (tx) => {
      if (id && (v.status === "MAINTENANCE" || v.status === "INACTIVE")) {
        const busy = await tx.load.findFirst({ where: { trailerId: id, status: ACTIVE_LOAD }, select: { loadNumber: true } });
        if (busy) throw new RuleError(`${v.unitNumber} is on ${busy.loadNumber} and can't go to the shop yet.`);
      }
      const row = id ? await tx.trailer.update({ where: { id }, data }) : await tx.trailer.create({ data });
      await audit(tx, {
        userId: user.id, action: id ? "TRAILER_UPDATED" : "TRAILER_CREATED", entityType: "Trailer", entityId: row.id,
        summary: `Trailer ${v.unitNumber} ${id ? "updated" : "registered"}`,
      });
      await auditOverride(tx, user, reason, { entityType: "Trailer", entityId: row.id, label: v.unitNumber }, hit);
    });
    revalidateAll();
    return { ok: true, message: id ? `${v.unitNumber} updated.` : `${v.unitNumber} registered.` };
  } catch (e) {
    return fail(e);
  }
}
