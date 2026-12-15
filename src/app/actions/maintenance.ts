"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission } from "@/lib/auth";
import { dollarsToCents, formatMoney } from "@/lib/money";
import { fromDateInput, todayInCompanyTz } from "@/lib/dates";
import { SERVICE_TYPES } from "@/lib/catalog";
import { type ActionResult, RuleError, dateStr, fail, invalid, optDateStr, reqText, revalidateAll } from "@/lib/action-utils";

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
    unitStatus: z.enum(["KEEP", "IN_SHOP", "BACK_IN_SERVICE"]),
    recordExpense: z.boolean(),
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
      if (!id && v.recordExpense && costCents > 0) {
        await tx.expense.create({
          data: {
            date: fromDateInput(v.date), category: "REPAIRS_MAINTENANCE", payee: v.vendor,
            description: `${v.type}: ${v.description} (${label})`, truckId: isTruck ? v.assetId : null, method: "CARD", amountCents: costCents,
          },
        });
      }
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
      await audit(tx, { userId: user.id, action: "MAINTENANCE_DELETED", entityType: "MaintenanceRecord", entityId: id, summary: `Deleted ${row.type} record (${formatMoney(row.costCents)}) — expense entries are not removed` });
    });
    revalidateAll();
    return { ok: true, message: "Service record deleted. Any linked expense stays in Expenses." };
  } catch (e) {
    return fail(e);
  }
}
