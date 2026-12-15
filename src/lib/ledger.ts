import "server-only";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { db } from "./db";
import { COMPANY_TZ } from "./dates";
import { driverGrossCents } from "./pay";
import { getLists } from "./lists";
import { labelOf } from "./list-kinds";

// One list of money lines for a date range. Dashboard, Reports, truck / pair reports and the owner P&L
// are all built from these lines, so every screen shows the same numbers.

export type Range = { from: string; to: string }; // yyyy-MM-dd inclusive, company time

export type MoneyLine = {
  date: string; // yyyy-MM-dd
  row: string; // P&L row
  section: "REVENUE" | "COST";
  amountCents: number; // revenue positive, costs positive (subtracted)
  category: string | null; // expense category (for per-cost-type owner %)
  truckId: string | null;
  trailerId: string | null;
  loadId: string | null;
  estimated?: boolean;
  note?: string;
};

export const ROW_ORDER = [
  "Load revenue", "Extra pay (detention, layover, lumper, TONU)",
  "Driver pay", "Dispatcher pay", "Contractor & office pay", "Reimbursements", "Cash advances (net of repayments)",
];

/** Rows that count as revenue. */
export const REVENUE_ROWS = new Set(["Load revenue", "Extra pay (detention, layover, lumper, TONU)"]);

export async function getMoneyLines(range: Range): Promise<{ lines: MoneyLine[]; loads: LedgerLoad[] }> {
  const start = fromZonedTime(`${range.from}T00:00:00`, COMPANY_TZ);
  const end = fromZonedTime(`${range.to}T23:59:59.999`, COMPANY_TZ);
  const dayStart = new Date(`${range.from}T00:00:00Z`);
  const dayEnd = new Date(`${range.to}T00:00:00Z`);
  const lists = await getLists();

  const [loads, expenses, statementLines, advances, looseAdjustments] = await Promise.all([
    getLedgerLoads(start, end),
    db.expense.findMany({ where: { date: { gte: dayStart, lte: dayEnd } } }),
    // Statement lines that are not load pay (bonus, extra, hours, flat, deductions, reimbursements, repayments),
    // dated by the statement's pay date. Load pay comes from the load itself.
    db.payLine.findMany({
      where: { kind: { not: "LOAD" }, statement: { payDate: { gte: dayStart, lte: dayEnd } } },
      include: { statement: { select: { payDate: true, payeeType: true, driver: { select: { truckId: true } } } }, load: { select: { truckId: true, trailerId: true } } },
    }),
    db.advance.findMany({ where: { voided: false, date: { gte: dayStart, lte: dayEnd } } }),
    // Older per-load adjustments not yet on a statement.
    db.settlement.findMany({ where: { isAdjustment: true, statementId: null, createdAt: { gte: start, lte: end } }, select: { grossCents: true, createdAt: true, memo: true, load: { select: { truckId: true } } } }),
  ]);

  const lines: MoneyLine[] = [];
  const day = (d: Date) => formatInTimeZone(d, COMPANY_TZ, "yyyy-MM-dd");

  for (const l of loads) {
    const base = { date: day(l.pickupDate), category: null, truckId: l.truckId, trailerId: l.trailerId, loadId: l.id };
    lines.push({ ...base, row: "Load revenue", section: "REVENUE", amountCents: l.rateCents });
    if (l.extrasCents) lines.push({ ...base, row: "Extra pay (detention, layover, lumper, TONU)", section: "REVENUE", amountCents: l.extrasCents });
    if (l.driverPay) lines.push({ ...base, row: "Driver pay", section: "COST", amountCents: l.driverPay, estimated: l.estimated });
    if (l.commission) lines.push({ ...base, row: "Dispatcher pay", section: "COST", amountCents: l.commission });
  }
  for (const pl of statementLines) {
    const date = pl.statement.payDate!.toISOString().slice(0, 10);
    const truckId = pl.load?.truckId ?? null;
    const trailerId = pl.load?.trailerId ?? null;
    const base = { date, category: null, truckId, trailerId, loadId: pl.loadId };
    if (pl.kind === "REIMBURSEMENT") lines.push({ ...base, row: "Reimbursements", section: "COST", amountCents: pl.amountCents, note: pl.description });
    else if (pl.kind === "ADVANCE_REPAYMENT") lines.push({ ...base, row: "Cash advances (net of repayments)", section: "COST", amountCents: pl.amountCents, note: pl.description });
    else if (pl.kind === "COMMISSION") continue; // dispatcher commission is already counted per load
    else {
      const row = pl.statement.payeeType === "DRIVER" ? "Driver pay" : pl.statement.payeeType === "DISPATCHER" ? "Dispatcher pay" : "Contractor & office pay";
      lines.push({ ...base, row, section: "COST", amountCents: pl.amountCents, note: pl.description, category: row === "Contractor & office pay" ? "CONTRACTOR_PAY" : null });
    }
  }
  for (const a of looseAdjustments) {
    lines.push({ date: day(a.createdAt), row: "Driver pay", section: "COST", amountCents: a.grossCents, category: null, truckId: a.load?.truckId ?? null, trailerId: null, loadId: null, note: a.memo ?? "Adjustment" });
  }
  for (const a of advances) {
    if (a.kind !== "ADVANCE") continue; // reimbursements count when paid on a statement
    lines.push({ date: a.date.toISOString().slice(0, 10), row: "Cash advances (net of repayments)", section: "COST", amountCents: a.amountCents, category: null, truckId: null, trailerId: null, loadId: a.loadId });
  }
  for (const e of expenses) {
    const income = e.category === "OTHER_INCOME";
    lines.push({
      date: e.date.toISOString().slice(0, 10),
      row: income ? "Other income" : labelOf(lists, "EXPENSE_CATEGORY", e.category),
      section: income ? "REVENUE" : "COST",
      amountCents: income ? Math.abs(e.amountCents) : e.amountCents,
      category: e.category, truckId: e.truckId, trailerId: e.trailerId, loadId: e.loadId, note: e.description,
    });
  }
  return { lines, loads };
}

export type LedgerLoad = Awaited<ReturnType<typeof getLedgerLoads>>[number];

/** Loads picked up in the range with driver pay (statement / settlement, or an estimate) and dispatcher commission. */
async function getLedgerLoads(start: Date, end: Date) {
  const loads = await db.load.findMany({
    where: { status: { not: "CANCELLED" }, pickupDate: { gte: start, lte: end } },
    include: {
      customer: { select: { id: true, name: true } },
      driver: { select: { id: true, name: true, payMethod: true, payRate: true } },
      truck: { select: { id: true, unitNumber: true } },
      dispatcher: { select: { name: true, commissionType: true, commissionRate: true } },
      settlement: { select: { grossCents: true } },
      payLines: { where: { kind: "LOAD", statement: { payeeType: "DRIVER" } }, select: { amountCents: true } },
      stops: { select: { state: true, city: true }, orderBy: { sequence: "asc" } },
    },
  });
  return loads.map((l) => {
    const terms = l.lockedPayMethod && l.lockedPayRate != null ? { payMethod: l.lockedPayMethod, payRate: l.lockedPayRate } : l.driver;
    // The pay statement decides pay; before that, the settlement; before delivery, an estimate.
    const onStatement = l.payLines.length ? l.payLines.reduce((s, p) => s + p.amountCents, 0) : null;
    const driverPay = onStatement ?? (l.settlement ? l.settlement.grossCents : l.driverId && terms ? driverGrossCents(terms, l) : 0);
    const total = l.rateCents + l.extrasCents;
    const commission = !l.dispatcher ? 0
      : l.dispatcher.commissionType === "PERCENT_GROSS" ? Math.round((total * l.dispatcher.commissionRate) / 10000)
        : l.dispatcher.commissionRate;
    return { ...l, driverPay, commission, estimated: onStatement == null && !l.settlement && !!terms && !!l.driverId };
  });
}

export function sumBy<T>(xs: T[], f: (x: T) => number) {
  return xs.reduce((s, x) => s + f(x), 0);
}

/** Company P&L rows (revenue minus costs). */
export function pnlRows(lines: MoneyLine[]) {
  const map = new Map<string, { row: string; section: MoneyLine["section"]; cents: number }>();
  for (const l of lines) {
    const k = `${l.section}|${l.row}`;
    const cur = map.get(k) ?? { row: l.row, section: l.section, cents: 0 };
    cur.cents += l.amountCents;
    map.set(k, cur);
  }
  const order = (r: string) => {
    const i = ROW_ORDER.indexOf(r);
    return i < 0 ? 100 : i;
  };
  const rows = [...map.values()].sort((a, b) => (a.section === b.section ? order(a.row) - order(b.row) || a.row.localeCompare(b.row) : a.section === "REVENUE" ? -1 : 1));
  const revenue = sumBy(rows.filter((r) => r.section === "REVENUE"), (r) => r.cents);
  const costs = sumBy(rows.filter((r) => r.section === "COST"), (r) => r.cents);
  return { rows, revenue, costs, net: revenue - costs };
}
