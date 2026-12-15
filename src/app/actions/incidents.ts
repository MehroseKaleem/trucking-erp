"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { dollarsToCents } from "@/lib/money";
import { fromDateTimeInput } from "@/lib/dates";
import { type ActionResult, fail, invalid, optText, revalidateAll } from "@/lib/action-utils";

const schema = z.object({
  kind: z.enum(["LATE", "CANCELLATION", "OTHER"]),
  driverId: optText, truckId: optText, loadId: optText,
  cause: z.string().trim().min(3, "What happened?").max(500),
  scheduledAt: z.string().optional(), actualAt: z.string().optional(),
  lateFee: z.string().optional(), cancellationCost: z.string().optional(), lostRevenue: z.string().optional(),
  notes: optText,
});
export type IncidentInput = z.input<typeof schema>;

/** Dispatchers report late arrivals, cancellations and other incidents. Only management enters / sees the money impact. */
export async function saveIncident(id: string | null, input: IncidentInput): Promise<ActionResult> {
  try {
    const user = await assertPermission("incidents:report");
    const parsed = schema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    const sched = v.scheduledAt ? fromDateTimeInput(v.scheduledAt) : null;
    const actual = v.actualAt ? fromDateTimeInput(v.actualAt) : null;
    const money = can(user.role, "incidents:money");
    const data = {
      kind: v.kind, driverId: v.driverId, truckId: v.truckId, loadId: v.loadId, cause: v.cause, notes: v.notes, scheduledAt: sched, actualAt: actual,
      minutesLate: sched && actual ? Math.max(0, Math.round((actual.getTime() - sched.getTime()) / 60000)) : null,
      ...(money ? { lateFeeCents: v.lateFee ? dollarsToCents(v.lateFee) : 0, cancellationCostCents: v.cancellationCost ? dollarsToCents(v.cancellationCost) : 0, lostRevenueCents: v.lostRevenue ? dollarsToCents(v.lostRevenue) : 0 } : {}),
    };
    const row = id ? await db.incident.update({ where: { id }, data }) : await db.incident.create({ data: { ...data, reportedById: user.id } });
    await audit(db, { userId: user.id, action: "INCIDENT_SAVED", entityType: "Incident", entityId: row.id, summary: `${v.kind.toLowerCase()} reported: ${v.cause}` });
    revalidateAll();
    return { ok: true, message: "Incident saved." };
  } catch (e) {
    return fail(e);
  }
}
