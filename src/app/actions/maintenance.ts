"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission } from "@/lib/auth";
import { dollarsToCents, formatMoney } from "@/lib/money";
import { fromDateInput, todayInCompanyTz } from "@/lib/dates";
import { SERVICE_TYPES } from "@/lib/catalog";
import { type ActionResult, RuleError, dateStr, fail, invalid, optDateStr, reqText, revalidateAll } from "@/lib/action-utils";
import { fmtDay } from "@/lib/dates";
import { auditOverride, duplicateReason, guardDuplicate, type DuplicateHit } from "@/lib/duplicates";

const schema = z
  .object({
    assetType: z.enum(["TRUCK", "TRAILER"]),
    assetId: z.string().min(1, "Select a unit"),
    date: dateStr("Service date").refine((d) => d <= todayInCompanyTz(), "Can't be in the future"),
    type: z.enum(SERVICE_TYPES),
    vendor: reqText("Vendor / shop"),
    description: reqText("Work performed"),
    odometer: z.string().trim().optional().refine((v) => !v || /^\d+$/.test(v), "Whole miles").transform((v) => (v ? Number(v) : null)),
    cost: z.string().trim().refine((v) => { const c = dollarsToCents(v || "0"); return c >= 0 && c <= 100_000_000; }, "Enter $0 to $1,000,000"),
    nextDueDate: optDateStr,
    engineHours: z.string().trim().optional().refine((v) => !v || /^\d+$/.test(v), "Whole hours").transform((v) => (v ? Number(v) : null)),
    unitStatus: z.enum(["KEEP", "IN_SHOP", "BACK_IN_SERVICE"]),
    // Kept for older forms; every service now creates its repair expense automatically.
    recordExpense: z.boolean().optional(),
    duplicateReason,
  })
  .refine((v) => !v.nextDueDate || v.nextDueDate > v.date, { path: ["nextDueDate"], message: "Must be after the service date" });
export type MaintenanceInput = z.input<typeof schema>;

export async function saveMaintenance(id: string | null, input: MaintenanceInput): Promise<ActionResult> {
  try {
    const user = await assertPermission("maintenance:edit");
    const parsed = schema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    const costCents = dollarsToCents(v.cost || "0");
    const isTruckAsset = v.assetType === "TRUCK";

    // Same service already saved? Same unit + date + service type + cost.
    const same = await db.maintenanceRecord.findFirst({
      where: { ...(id ? { id: { not: id } } : {}), ...(isTruckAsset ? { truckId: v.assetId } : { trailerId: v.assetId }), date: fromDateInput(v.date), type: v.type, costCents },
      select: { id: true, type: true, date: true },
    });
    const hit: DuplicateHit | null = same ? { message: `${same.type} on ${fmtDay(same.date)} for ${formatMoney(costCents)} is already saved for this unit.`, href: `/maintenance?open=${same.id}`, entityType: "MaintenanceRecord", entityId: same.id } : null;
    const reason = guardDuplicate(hit, v.duplicateReason);

    const msg = await db.$transaction(async (tx) => {
      const isTruck = v.assetType === "TRUCK";
      const unit = isTruck
        ? await tx.truck.findUniqueOrThrow({ where: { id: v.assetId }, select: { unitNumber: true } })
        : await tx.trailer.findUniqueOrThrow({ where: { id: v.assetId }, select: { unitNumber: true } });
      const label = isTruck ? `Unit ${unit.unitNumber}` : `Trailer ${unit.unitNumber}`;

      if (v.unitStatus === "IN_SHOP") {
        const busy = await tx.load.findFirst({
          where: { status: { in: ["BOOKED", "AT_PICKUP", "IN_TRANSIT"] }, ...(isTruck ? { truckId: v.assetId } : { trailerId: v.assetId }) },
          select: { loadNumber: true },
        });
        if (busy) throw new RuleError(`${label} is on ${busy.loadNumber}. Deliver or unassign it before putting it in the shop.`);
      }

      const data = {
        truckId: isTruck ? v.assetId : null,
        trailerId: isTruck ? null : v.assetId,
        date: fromDateInput(v.date),
        type: v.type,
        vendor: v.vendor,
        description: v.description,
        odometer: isTruck ? v.odometer : null,
        engineHours: isTruck ? null : v.engineHours,
        costCents,
        nextDueDate: v.nextDueDate ? fromDateInput(v.nextDueDate) : null,
      };
      const row = id ? await tx.maintenanceRecord.update({ where: { id }, data }) : await tx.maintenanceRecord.create({ data });

      if (v.unitStatus !== "KEEP") {
        if (isTruck) await tx.truck.update({ where: { id: v.assetId }, data: { status: v.unitStatus === "IN_SHOP" ? "MAINTENANCE" : "AVAILABLE" } });
        else await tx.trailer.update({ where: { id: v.assetId }, data: { status: v.unitStatus === "IN_SHOP" ? "MAINTENANCE" : "AVAILABLE" } });
      }
      if (isTruck && v.odometer) {
        // Only ever move the odometer forward.
        await tx.truck.updateMany({ where: { id: v.assetId, odometer: { lt: v.odometer } }, data: { odometer: v.odometer } });
      }
      // Every service logged here has its repair expense, created and kept in step automatically.
      const expData = {
        date: fromDateInput(v.date), category: v.type === "Tires" ? "TIRES" : "REPAIRS_MAINTENANCE", payee: v.vendor,
        description: `${v.type}: ${v.description} (${label})`, truckId: isTruck ? v.assetId : null, trailerId: isTruck ? null : v.assetId,
        method: "CARD", amountCents: costCents, source: "MAINTENANCE", sourceId: row.id,
      };
      const linked = row.expenseId ? await tx.expense.findUnique({ where: { id: row.expenseId }, select: { id: true } }) : null;
      if (costCents > 0) {
        if (linked) await tx.expense.update({ where: { id: linked.id }, data: expData });
        else {
          const e = await tx.expense.create({ data: expData });
          await tx.maintenanceRecord.update({ where: { id: row.id }, data: { expenseId: e.id } });
        }
      } else if (linked) {
        await tx.expense.delete({ where: { id: linked.id } });
        await tx.maintenanceRecord.update({ where: { id: row.id }, data: { expenseId: null } });
      }
      // Reefer service by engine hours: record the hours at this service.
      if (!isTruck && v.engineHours != null && v.type === "Reefer Unit") {
        const tr = await tx.trailer.findUniqueOrThrow({ where: { id: v.assetId }, select: { reeferEngineHours: true } });
        await tx.trailer.update({ where: { id: v.assetId }, data: { reeferLastServiceHours: v.engineHours, reeferEngineHours: Math.max(tr.reeferEngineHours ?? 0, v.engineHours) } });
      }
      await auditOverride(tx, user, reason, { entityType: "MaintenanceRecord", entityId: row.id, label: v.type }, hit);
      await audit(tx, {
        userId: user.id, action: id ? "MAINTENANCE_UPDATED" : "MAINTENANCE_CREATED", entityType: "MaintenanceRecord", entityId: row.id,
        summary: `${v.type} on ${label} — ${formatMoney(costCents)}${v.unitStatus === "IN_SHOP" ? " (in shop)" : v.unitStatus === "BACK_IN_SERVICE" ? " (back in service)" : ""}`,
      });
      return id ? "Service record updated." : `${v.type} logged for ${label}.`;
    });
    revalidateAll();
    return { ok: true, message: msg };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteMaintenance(id: string): Promise<ActionResult> {
  try {
    const user = await assertPermission("maintenance:edit");
    await db.$transaction(async (tx) => {
      const row = await tx.maintenanceRecord.delete({ where: { id } });
      // Its repair expense goes with it, so Maintenance and Expenses stay the same.
      if (row.expenseId) await tx.expense.deleteMany({ where: { id: row.expenseId } });
      await audit(tx, { userId: user.id, action: "MAINTENANCE_DELETED", entityType: "MaintenanceRecord", entityId: id, summary: `Deleted ${row.type} record (${formatMoney(row.costCents)}) and its expense` });
    });
    revalidateAll();
    return { ok: true, message: "Service record and its expense deleted." };
  } catch (e) {
    return fail(e);
  }
}
