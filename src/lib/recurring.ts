import "server-only";
import { db } from "./db";
import { formatMoney } from "./money";
import { todayInCompanyTz } from "./dates";

const monthStart = (m: string) => new Date(`${m}-01T00:00:00.000Z`);
const nextMonth = (m: string) => {
  const [y, mo] = m.split("-").map(Number);
  return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`;
};
const monthOfDay = (d: Date) => d.toISOString().slice(0, 7);
export const monthLabel = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });

/** Months from `from` to `to` inclusive (yyyy-MM). */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let m = from; m <= to && out.length < 240; m = nextMonth(m)) out.push(m);
  return out;
}

type PolicyWithUnits = Awaited<ReturnType<typeof loadPolicies>>[number];
async function loadPolicies(policyId?: string) {
  return db.insurancePolicy.findMany({
    where: { active: true, ...(policyId ? { id: policyId } : {}) },
    include: { units: { include: { truck: { select: { unitNumber: true } }, trailer: { select: { unitNumber: true } } } } },
  });
}

/** Each covered unit's share of one month's premium (equal, by amount, or by %). */
export function policyMonthSplit(p: PolicyWithUnits, month: string): { unitId: string; truckId: string | null; trailerId: string | null; label: string; cents: number }[] {
  const start = monthStart(month);
  const end = monthStart(nextMonth(month));
  if (p.startDate >= end || p.endDate < start) return [];
  const units = p.units.filter((u) => u.addedOn < end && (!u.removedOn || u.removedOn > start));
  if (!units.length) return [];
  const monthly = p.premiumPeriod === "YEARLY" ? Math.round(p.premiumCents / 12) : p.premiumCents;
  const label = (u: (typeof units)[number]) => (u.truck ? `Unit ${u.truck.unitNumber}` : u.trailer?.unitNumber ?? "Unit");
  if (p.splitMethod === "AMOUNT") return units.map((u) => ({ unitId: u.id, truckId: u.truckId, trailerId: u.trailerId, label: label(u), cents: u.amountCents ?? 0 }));
  if (p.splitMethod === "PERCENT") return units.map((u) => ({ unitId: u.id, truckId: u.truckId, trailerId: u.trailerId, label: label(u), cents: Math.round((monthly * (u.bps ?? 0)) / 10000) }));
  // Equal: $1,850 / 3 = $616.67, $616.67, $616.66 — the parts always add up to the premium.
  const base = Math.floor(monthly / units.length);
  let left = monthly - base * units.length;
  return units.map((u) => {
    const extra = left > 0 ? 1 : 0;
    left -= extra;
    return { unitId: u.id, truckId: u.truckId, trailerId: u.trailerId, label: label(u), cents: base + extra };
  });
}

/**
 * Record each month's insurance premium on every covered unit, and each repeating expense,
 * up to this month. A month already recorded is never added twice (Expense.periodKey is unique).
 */
export async function recordMonthlyExpenses(policyId: string | null): Promise<number> {
  const thisMonth = todayInCompanyTz().slice(0, 7);
  let created = 0;
  const policies = await loadPolicies(policyId ?? undefined);
  for (const p of policies) {
    const last = monthOfDay(p.endDate) < thisMonth ? monthOfDay(p.endDate) : thisMonth;
    for (const m of monthsBetween(monthOfDay(p.startDate), last)) {
      for (const part of policyMonthSplit(p, m)) {
        if (part.cents <= 0) continue;
        // Keyed by the truck / trailer (not the coverage row), so editing a policy never records a month twice.
        const periodKey = `policy:${p.id}:${part.truckId ?? part.trailerId}:${m}`;
        const r = await db.expense.createMany({
          data: [{
            date: monthStart(m), category: "INSURANCE", payee: p.carrier, method: "ACH", amountCents: part.cents,
            description: `${p.policyNumber} premium — ${monthLabel(m)} (${part.label} share ${formatMoney(part.cents)})`,
            truckId: part.truckId, trailerId: part.trailerId, source: "INSURANCE", sourceId: p.id, periodKey,
          }],
          skipDuplicates: true,
        });
        created += r.count;
      }
    }
  }
  if (!policyId) {
    const rec = await db.recurringExpense.findMany({ where: { active: true } });
    for (const r of rec) {
      const last = r.endMonth && r.endMonth < thisMonth ? r.endMonth : thisMonth;
      for (const m of monthsBetween(r.startMonth, last)) {
        const day = String(Math.min(Math.max(r.dayOfMonth, 1), 28)).padStart(2, "0");
        if (`${m}-${day}` > todayInCompanyTz()) continue;
        const res = await db.expense.createMany({
          data: [{
            date: new Date(`${m}-${day}T00:00:00.000Z`), category: r.category, payee: r.payee, method: "ACH", amountCents: r.amountCents,
            description: `${r.name} — ${monthLabel(m)}`, truckId: r.truckId, trailerId: r.trailerId, source: "RECURRING", sourceId: r.id,
            periodKey: `recurring:${r.id}:${m}`,
          }],
          skipDuplicates: true,
        });
        created += res.count;
      }
    }
  }
  return created;
}
