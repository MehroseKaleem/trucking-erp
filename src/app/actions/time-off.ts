"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { AuthError, assertPermission, getCurrentUser } from "@/lib/auth";
import { fmtDay, fromDateInput } from "@/lib/dates";
import { type ActionResult, dateStr, fail, invalid, revalidateAll } from "@/lib/action-utils";

const schema = z.object({
  startDate: dateStr("First day off"),
  endDate: dateStr("Last day off"),
  reason: z.string().trim().max(300).optional(),
  // The office can enter a request for someone else.
  personType: z.enum(["DRIVER", "DISPATCHER", "TEAM", "USER"]).optional(),
  personId: z.string().optional(),
}).refine((v) => v.endDate >= v.startDate, { path: ["endDate"], message: "Must be on or after the first day" });
export type TimeOffInput = z.input<typeof schema>;

/** A person asks for time off; the Owner approves or declines. */
export async function requestTimeOff(input: TimeOffInput): Promise<ActionResult> {
  try {
    const user = await getCurrentUser();
    if (!user) throw new AuthError("You are signed out.");
    const parsed = schema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    let personType = user.driverId ? "DRIVER" : user.dispatcherId ? "DISPATCHER" : "USER";
    let personId = user.driverId ?? user.dispatcherId ?? user.id;
    let personName = user.name;
    if (v.personType && v.personId && user.role === "OWNER") {
      personType = v.personType;
      personId = v.personId;
      personName = v.personType === "DRIVER" ? (await db.driver.findUniqueOrThrow({ where: { id: v.personId } })).name : v.personType === "DISPATCHER" ? (await db.dispatcher.findUniqueOrThrow({ where: { id: v.personId } })).name : v.personType === "TEAM" ? (await db.teamMember.findUniqueOrThrow({ where: { id: v.personId } })).name : personName;
    }
    const r = await db.timeOffRequest.create({ data: { personType, personId, personName, startDate: fromDateInput(v.startDate), endDate: fromDateInput(v.endDate), reason: v.reason || null, requestedById: user.id } });
    const owners = await db.user.findMany({ where: { role: "OWNER", active: true }, select: { id: true } });
    for (const o of owners) await db.notification.create({ data: { userId: o.id, title: `Time off request: ${personName}`, body: `${fmtDay(r.startDate)} – ${fmtDay(r.endDate)}${v.reason ? ` · ${v.reason}` : ""}`, href: "/time-off" } });
    await audit(db, { userId: user.id, action: "TIMEOFF_REQUESTED", entityType: "TimeOffRequest", entityId: r.id, summary: `${personName} asked for time off ${fmtDay(r.startDate)} – ${fmtDay(r.endDate)}` });
    revalidateAll();
    return { ok: true, message: "Request sent to the Owner." };
  } catch (e) {
    return fail(e);
  }
}

export async function decideTimeOff(id: string, approve: boolean): Promise<ActionResult> {
  try {
    const user = await assertPermission("timeoff:decide");
    const r = await db.timeOffRequest.update({ where: { id }, data: { status: approve ? "APPROVED" : "DECLINED", decidedById: user.id, decidedAt: new Date() } });
    const requester = r.requestedById ? await db.user.findUnique({ where: { id: r.requestedById }, select: { id: true } }) : null;
    if (requester) await db.notification.create({ data: { userId: requester.id, title: `Time off ${approve ? "approved" : "declined"}`, body: `${fmtDay(r.startDate)} – ${fmtDay(r.endDate)}`, href: "/time-off" } });
    await audit(db, { userId: user.id, action: "TIMEOFF_DECIDED", entityType: "TimeOffRequest", entityId: id, summary: `Time off for ${r.personName} ${approve ? "approved" : "declined"}` });
    revalidateAll();
    return { ok: true, message: approve ? "Approved." : "Declined." };
  } catch (e) {
    return fail(e);
  }
}
