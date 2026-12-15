"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission } from "@/lib/auth";
import { fromDateInput, todayInCompanyTz } from "@/lib/dates";
import { addDaysStr, dispatcherPayDate, driverPayDate, weekStartOf } from "@/lib/pay-schedule";
import { getCompanyPaySchedule } from "@/lib/pay-periods";
import { type ActionResult, fail, revalidateAll } from "@/lib/action-utils";

/** "Add weeks": make the next Mon–Sun weeks on the usual schedule. */
export async function addPayWeeks(count: number): Promise<ActionResult> {
  try {
    const user = await assertPermission("settlements:create");
    const n = z.number().int().min(1).max(26).parse(count);
    const sched = await getCompanyPaySchedule();
    const last = await db.payPeriod.findFirst({ orderBy: { weekStart: "desc" } });
    let start = last ? addDaysStr(last.weekStart.toISOString().slice(0, 10), 7) : addDaysStr(weekStartOf(todayInCompanyTz()), -14);
    for (let i = 0; i < n; i++, start = addDaysStr(start, 7)) {
      if (await db.payPeriod.findFirst({ where: { weekStart: fromDateInput(start) } })) continue;
      await db.payPeriod.create({
        data: { weekStart: fromDateInput(start), weekEnd: fromDateInput(addDaysStr(start, 6)), payDate: fromDateInput(driverPayDate(start, sched.driverLag)), dispatcherPayDate: fromDateInput(dispatcherPayDate(start, sched.dispatcherLag)) },
      });
    }
    await audit(db, { userId: user.id, action: "PAY_PERIOD_UPDATED", entityType: "PayPeriod", entityId: "weeks", summary: `Added ${n} pay week(s)` });
    revalidateAll();
    return { ok: true, message: `${n} week${n === 1 ? "" : "s"} added.` };
  } catch (e) {
    return fail(e);
  }
}

/** Change a week's pay date or dispatcher pay date (e.g. for a holiday). */
export async function updatePayPeriod(id: string, patch: { payDate?: string; dispatcherPayDate?: string }): Promise<ActionResult> {
  try {
    const user = await assertPermission("settlements:create");
    const ok = (v?: string) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v);
    if (!ok(patch.payDate) || !ok(patch.dispatcherPayDate)) return { ok: false, error: "Invalid date." };
    const p = await db.payPeriod.update({ where: { id }, data: { ...(patch.payDate ? { payDate: fromDateInput(patch.payDate) } : {}), ...(patch.dispatcherPayDate ? { dispatcherPayDate: fromDateInput(patch.dispatcherPayDate) } : {}) } });
    await audit(db, { userId: user.id, action: "PAY_PERIOD_UPDATED", entityType: "PayPeriod", entityId: id, summary: `Pay week ${p.weekStart.toISOString().slice(0, 10)}: pay date ${p.payDate.toISOString().slice(0, 10)}, dispatcher ${p.dispatcherPayDate.toISOString().slice(0, 10)}` });
    revalidateAll();
    return { ok: true, message: "Saved." };
  } catch (e) {
    return fail(e);
  }
}
