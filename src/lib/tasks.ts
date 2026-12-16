import "server-only";
import type { Role } from "@prisma/client";
import { db } from "./db";
import { daysUntil, fmtDay, fromDateInput, todayInCompanyTz } from "./dates";
import { sendEmail } from "./email";

// Expiration tasks: 60 days before a paper expires a task is opened and assigned.
// Reminders go out in the app and by email at 60, 30, 14 and 7 days, on the day, and every day after.
// Uploading the new paper (new date) closes the task and plans the next one.

import { ASSIGN_AREA_LABEL, DEFAULT_ASSIGNMENTS, type AssignArea, type Assignments } from "./task-areas";
export { ASSIGN_AREA_LABEL, DEFAULT_ASSIGNMENTS, type AssignArea, type Assignments };

/** DQ checklist codes → the document category that satisfies them. */
export const DQ_CATEGORY: Record<string, string> = { MVR: "MVR", DRUG_TEST: "Drug Test", CLEARINGHOUSE: "Clearinghouse", ROAD_TEST: "Road Test", W9: "W-9" };

const DAY = 86400000;
const iso = (d: Date) => d.toISOString().slice(0, 10);

type Obligation = {
  sourceKey: string;
  title: string;
  area: string;
  assignArea: AssignArea;
  subjectType: string;
  subjectId: string | null;
  href: string;
  due: Date | null; // null = missing (open now)
  driverId?: string | null;
};

export async function getAssignments(): Promise<Assignments> {
  const c = await db.company.findFirst({ select: { taskAssignments: true } });
  return { ...DEFAULT_ASSIGNMENTS, ...((c?.taskAssignments as Partial<Assignments> | null) ?? {}) };
}

async function obligations(): Promise<Obligation[]> {
  const [drivers, trucks, trailers, docs, policies, pm, dqItems] = await Promise.all([
    db.driver.findMany({ where: { active: true }, select: { id: true, name: true, cdlExpiry: true, medicalExpiry: true } }),
    db.truck.findMany({ where: { status: { not: "INACTIVE" } }, select: { id: true, unitNumber: true, dotInspectionExpiry: true, registrationExpiry: true } }),
    db.trailer.findMany({
      where: { status: { not: "INACTIVE" } },
      select: { id: true, unitNumber: true, dotInspectionExpiry: true, registrationExpiry: true, reeferEngineHours: true, reeferServiceEveryHours: true, reeferLastServiceHours: true },
    }),
    db.document.findMany({ select: { id: true, entityType: true, entityId: true, category: true, name: true, expiresAt: true, createdAt: true } }),
    db.insurancePolicy.findMany({ where: { active: true }, select: { id: true, carrier: true, policyNumber: true, endDate: true } }),
    db.maintenanceRecord.findMany({
      where: { nextDueDate: { not: null } },
      orderBy: { date: "desc" },
      select: { id: true, truckId: true, trailerId: true, type: true, nextDueDate: true, truck: { select: { unitNumber: true, status: true } }, trailer: { select: { unitNumber: true, status: true } } },
    }),
    db.listItem.findMany({ where: { kind: "DQ_ITEM", active: true }, orderBy: { sortOrder: "asc" } }),
  ]);
  const out: Obligation[] = [];
  const covered = new Set(["CDL", "Medical Card", "Annual Inspection", "Registration", "IRP / Cab Card"]);

  for (const d of drivers) {
    const href = `/drivers?open=${d.id}`;
    out.push({ sourceKey: `driver-cdl-${d.id}`, title: `${d.name}: renew CDL`, area: "Driver", assignArea: "driverOther", subjectType: "Driver", subjectId: d.id, href, due: d.cdlExpiry, driverId: d.id });
    out.push({ sourceKey: `driver-med-${d.id}`, title: `${d.name}: renew DOT medical card`, area: "Driver", assignArea: "driverMedical", subjectType: "Driver", subjectId: d.id, href, due: d.medicalExpiry, driverId: d.id });
    // DQ file: each item needs an uploaded paper with a date. A missing item becomes a task.
    for (const item of dqItems) {
      const cat = DQ_CATEGORY[item.code] ?? item.label;
      const mine = docs.filter((x) => x.entityType === "Driver" && x.entityId === d.id && x.category === cat);
      const latest = mine.sort((a, b) => (b.expiresAt?.getTime() ?? b.createdAt.getTime()) - (a.expiresAt?.getTime() ?? a.createdAt.getTime()))[0];
      if (!latest) out.push({ sourceKey: `driver-dq-${item.code}-${d.id}`, title: `${d.name}: upload ${item.label} (DQ file)`, area: "Driver", assignArea: "driverOther", subjectType: "Driver", subjectId: d.id, href, due: null });
      else if (latest.expiresAt) out.push({ sourceKey: `driver-dq-${item.code}-${d.id}`, title: `${d.name}: renew ${item.label} (DQ file)`, area: "Driver", assignArea: "driverOther", subjectType: "Driver", subjectId: d.id, href, due: latest.expiresAt });
    }
  }
  for (const t of trucks) {
    const href = `/trucks?open=${t.id}`;
    out.push({ sourceKey: `truck-dot-${t.id}`, title: `Unit ${t.unitNumber}: DOT annual inspection`, area: "Truck", assignArea: "truck", subjectType: "Truck", subjectId: t.id, href, due: t.dotInspectionExpiry });
    out.push({ sourceKey: `truck-reg-${t.id}`, title: `Unit ${t.unitNumber}: renew registration`, area: "Truck", assignArea: "truck", subjectType: "Truck", subjectId: t.id, href, due: t.registrationExpiry });
  }
  for (const t of trailers) {
    const href = `/trailers?open=${t.id}`;
    out.push({ sourceKey: `trailer-dot-${t.id}`, title: `${t.unitNumber}: DOT annual inspection`, area: "Trailer", assignArea: "trailer", subjectType: "Trailer", subjectId: t.id, href, due: t.dotInspectionExpiry });
    if (t.registrationExpiry) out.push({ sourceKey: `trailer-reg-${t.id}`, title: `${t.unitNumber}: renew registration`, area: "Trailer", assignArea: "trailer", subjectType: "Trailer", subjectId: t.id, href, due: t.registrationExpiry });
    // Reefer service by engine hours: a task 100 hours before the interval is reached.
    if (t.reeferServiceEveryHours && t.reeferEngineHours != null) {
      const next = (t.reeferLastServiceHours ?? 0) + t.reeferServiceEveryHours;
      if (t.reeferEngineHours >= next - 100) {
        out.push({ sourceKey: `trailer-reefer-${t.id}-${next}`, title: `${t.unitNumber}: reefer service due at ${next.toLocaleString()} engine hours (now ${t.reeferEngineHours.toLocaleString()})`, area: "Trailer", assignArea: "maintenance", subjectType: "Trailer", subjectId: t.id, href, due: null });
      }
    }
  }
  // Other dated papers (company papers, permits, insurance cards ...): latest per record + category.
  const latest = new Map<string, (typeof docs)[number]>();
  for (const d of docs) {
    if (!d.expiresAt || covered.has(d.category) || Object.values(DQ_CATEGORY).includes(d.category) || ["Load", "PayStatement"].includes(d.entityType)) continue;
    const k = `${d.entityType}-${d.entityId ?? "co"}-${d.category}`;
    const cur = latest.get(k);
    if (!cur || d.expiresAt > cur.expiresAt!) latest.set(k, d);
  }
  const truckName = new Map(trucks.map((t) => [t.id, `Unit ${t.unitNumber}`]));
  const trailerName = new Map(trailers.map((t) => [t.id, t.unitNumber]));
  const driverName = new Map(drivers.map((d) => [d.id, d.name]));
  for (const [k, d] of latest) {
    const area = d.entityType === "Company" ? "Company" : d.entityType;
    const who = d.entityType === "Truck" ? truckName.get(d.entityId!) : d.entityType === "Trailer" ? trailerName.get(d.entityId!) : d.entityType === "Driver" ? driverName.get(d.entityId!) : d.entityType === "InsurancePolicy" ? "Policy" : "Company";
    if (!who) continue; // record inactive / removed
    const href = d.entityType === "Truck" ? `/trucks?open=${d.entityId}` : d.entityType === "Trailer" ? `/trailers?open=${d.entityId}` : d.entityType === "Driver" ? `/drivers?open=${d.entityId}` : d.entityType === "InsurancePolicy" ? `/insurance?open=${d.entityId}` : `/documents?open=${d.id}`;
    const assignArea: AssignArea = d.entityType === "Truck" ? "truck" : d.entityType === "Trailer" ? "trailer" : d.entityType === "Driver" ? "driverOther" : d.entityType === "InsurancePolicy" ? "policy" : "company";
    out.push({ sourceKey: `doc-${k}`, title: `${who}: renew ${d.name}`, area, assignArea, subjectType: d.entityType, subjectId: d.entityId, href, due: d.expiresAt });
  }
  for (const p of policies) {
    out.push({ sourceKey: `policy-${p.id}`, title: `Renew ${p.carrier} policy ${p.policyNumber}`, area: "Policy", assignArea: "policy", subjectType: "InsurancePolicy", subjectId: p.id, href: `/insurance?open=${p.id}`, due: p.endDate });
  }
  const seen = new Set<string>();
  for (const r of pm) {
    const k = `${r.truckId ?? r.trailerId}-${r.type}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const unit = r.truck ?? r.trailer;
    if (!unit || unit.status === "INACTIVE") continue;
    const label = r.truck ? `Unit ${r.truck.unitNumber}` : r.trailer!.unitNumber;
    out.push({ sourceKey: `pm-${k}`, title: `${label}: ${r.type} due`, area: r.truckId ? "Truck" : "Trailer", assignArea: "maintenance", subjectType: r.truckId ? "Truck" : "Trailer", subjectId: r.truckId ?? r.trailerId, href: `/maintenance?open=${r.id}`, due: r.nextDueDate });
  }
  return out;
}

async function resolveAssignees(o: Obligation, cfg: Assignments, users: { id: string; role: Role; driverId: string | null }[]): Promise<string[]> {
  const ids = new Set<string>();
  for (const a of cfg[o.assignArea] ?? []) {
    if (a.startsWith("user:")) ids.add(a.slice(5));
    else if (a === "DRIVER") {
      const u = o.driverId ? users.find((x) => x.driverId === o.driverId) : null;
      if (u) ids.add(u.id);
    } else users.filter((u) => u.role === a).forEach((u) => ids.add(u.id));
  }
  // Nobody to give it to → the Owner gets it.
  if (ids.size === 0) users.filter((u) => u.role === "OWNER").forEach((u) => ids.add(u.id));
  return [...ids];
}

let lastRun = 0;

/**
 * Bring tasks in step with the papers: open tasks 60 days ahead, plan future ones,
 * close tasks whose paper was renewed, and (optionally) send due reminders.
 */
export async function syncTasks(opts: { sendReminders: boolean; force?: boolean } = { sendReminders: true }) {
  if (!opts.force && !opts.sendReminders && Date.now() - lastRun < 2000) return;
  lastRun = Date.now();
  const [obs, cfg, users, company] = await Promise.all([
    obligations(),
    getAssignments(),
    db.user.findMany({ where: { active: true }, select: { id: true, role: true, driverId: true, email: true, name: true } }),
    db.company.findFirst({ select: { reminderDays: true, name: true } }),
  ]);
  const lead = Math.max(...(company?.reminderDays ?? "60").split(",").map(Number).filter((n) => Number.isFinite(n)), 0) || 60;
  const today = fromDateInput(todayInCompanyTz());
  const existing = await db.task.findMany({ where: { NOT: { sourceKey: { startsWith: "manual-" } } } });
  const live = new Set<string>();

  for (const o of obs) {
    const dueKey = o.due ? iso(o.due) : "none";
    live.add(`${o.sourceKey}|${dueKey}`);
    const start = o.due ? new Date(o.due.getTime() - lead * DAY) : today;
    const status = start <= today ? "OPEN" : "PLANNED";
    const assigneeIds = await resolveAssignees(o, cfg, users);
    const cur = existing.find((t) => t.sourceKey === o.sourceKey && t.dueKey === dueKey);
    if (!cur) {
      await db.task.create({
        data: { sourceKey: o.sourceKey, dueKey, title: o.title, area: o.area, subjectType: o.subjectType, subjectId: o.subjectId, href: o.href, dueDate: o.due, startDate: start, status, assigneeIds },
      });
    } else if (cur.status === "OPEN" || cur.status === "PLANNED") {
      // Only write when something changed (this runs on every Dashboard / Tasks visit).
      const same =
        cur.title === o.title && cur.href === o.href && cur.status === status && cur.startDate?.toISOString().slice(0, 10) === start.toISOString().slice(0, 10) &&
        cur.assigneeIds.length === assigneeIds.length && cur.assigneeIds.every((x, i) => x === assigneeIds[i]);
      if (!same) await db.task.update({ where: { id: cur.id }, data: { title: o.title, href: o.href, status, startDate: start, assigneeIds } });
    }
  }
  // Paper renewed (new date) or problem solved → close the old task.
  for (const t of existing) {
    if ((t.status === "OPEN" || t.status === "PLANNED") && !live.has(`${t.sourceKey}|${t.dueKey}`)) {
      const renewed = obs.find((o) => o.sourceKey === t.sourceKey);
      await db.task.update({
        where: { id: t.id },
        data: {
          status: renewed || t.status === "OPEN" ? "DONE" : "CANCELLED",
          closedAt: new Date(),
          closedNote: renewed?.due ? `New paper on file — expires ${fmtDay(renewed.due)}. Next task planned.` : renewed ? "Updated." : "Paper uploaded / no longer needed.",
        },
      });
    }
  }
  if (opts.sendReminders) await sendDueReminders(lead, company?.name ?? "Trucking ERP", users);
}

async function sendDueReminders(lead: number, companyName: string, users: { id: string; email: string; name: string }[]) {
  const company = await db.company.findFirst({ select: { reminderDays: true } });
  const steps = (company?.reminderDays ?? "60,30,14,7,0").split(",").map(Number).filter((n) => Number.isFinite(n) && n >= 0).sort((a, b) => a - b);
  const open = await db.task.findMany({ where: { status: "OPEN" }, include: { reminders: { select: { label: true } } } });
  const todayStr = todayInCompanyTz();
  const baseUrl = process.env.APP_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "");

  for (const t of open) {
    let label: string | null = null;
    if (!t.dueDate) label = "open";
    else {
      const days = daysUntil(t.dueDate);
      if (days < 0) label = `after-${todayStr}`;
      else {
        const stage = steps.find((s) => days <= s); // smallest step the date has reached
        if (stage != null && stage <= lead) label = String(stage);
      }
    }
    if (!label || t.reminders.some((r) => r.label === label)) continue;
    const days = t.dueDate ? daysUntil(t.dueDate) : null;
    const when = days == null ? "missing" : days < 0 ? `expired ${-days} day${days === -1 ? "" : "s"} ago (${fmtDay(t.dueDate)})` : days === 0 ? "expires today" : `expires in ${days} days (${fmtDay(t.dueDate)})`;
    const title = `${t.title} — ${when}`;
    let emailed = false;
    for (const uid of t.assigneeIds) {
      await db.notification.create({ data: { userId: uid, title, body: "Upload the new paper with its new date to close this task.", href: t.href } });
      const u = users.find((x) => x.id === uid);
      if (u?.email) {
        const ok = await sendEmail({
          to: u.email,
          subject: `[${companyName}] ${title}`,
          text: `Hi ${u.name},\n\n${title}.\nUpload the new paper with its new date to close this task.\n\nOpen it: ${baseUrl}${t.href}\n`,
        });
        emailed = emailed || ok;
      }
    }
    await db.taskReminder.create({ data: { taskId: t.id, label, emailed } }).catch(() => undefined);
  }
}
