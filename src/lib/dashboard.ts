import "server-only";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { addMonths } from "date-fns";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { COMPANY_TZ, todayInCompanyTz } from "./dates";
import { getMoneyLines, pnlRows } from "./ledger";

export type Period = "MTD" | "QTD" | "YTD" | "ALL";

/** Start of the period in company local time, as a UTC instant (null = all time). */
function periodStart(period: Period): Date | null {
  if (period === "ALL") return null;
  const [y, m] = formatInTimeZone(new Date(), COMPANY_TZ, "yyyy-MM").split("-").map(Number);
  const month = period === "MTD" ? m : period === "QTD" ? Math.floor((m - 1) / 3) * 3 + 1 : 1;
  return fromZonedTime(`${y}-${String(month).padStart(2, "0")}-01T00:00:00`, COMPANY_TZ);
}

export async function getDashboard(opts: { period: Period; truckId?: string; dispatcherId?: string }) {
  const start = periodStart(opts.period);
  const loadWhere: Prisma.LoadWhereInput = {
    status: { not: "CANCELLED" },
    ...(start && { pickupDate: { gte: start } }),
    ...(opts.truckId && { truckId: opts.truckId }),
    ...(opts.dispatcherId && { dispatcherId: opts.dispatcherId }),
  };
  // @db.Date columns hold the calendar day at UTC midnight
  const startDay = start ? new Date(`${formatInTimeZone(start, COMPANY_TZ, "yyyy-MM-dd")}T00:00:00Z`) : null;
  const expenseWhere: Prisma.ExpenseWhereInput = {
    ...(startDay && { date: { gte: startDay } }),
    ...(opts.truckId && { truckId: opts.truckId }),
  };

  const sixMonthsAgo = new Date(`${formatInTimeZone(addMonths(new Date(), -5), COMPANY_TZ, "yyyy-MM")}-01T00:00:00Z`);

  const [loads, expenses, unpaidInvoices, dueSettlements, trucks, allOpen, chartLoads, chartExpenses] = await Promise.all([
    db.load.findMany({ where: loadWhere, select: { id: true, status: true, rateCents: true, extrasCents: true, totalMiles: true, loadedMiles: true, truckId: true } }),
    db.expense.findMany({ where: expenseWhere, select: { category: true, amountCents: true } }),
    db.invoice.findMany({ where: { status: "UNPAID" }, select: { balanceCents: true, dueDate: true } }),
    db.settlement.aggregate({ where: { status: "DUE" }, _sum: { netCents: true }, _count: true }),
    db.truck.findMany({ orderBy: { unitNumber: "asc" }, select: { id: true, unitNumber: true, status: true } }),
    db.load.findMany({ where: { status: { in: ["BOOKED", "AT_PICKUP", "IN_TRANSIT"] } }, select: { status: true, truckId: true } }),
    db.load.findMany({
      where: { status: { not: "CANCELLED" }, pickupDate: { gte: fromZonedTime(sixMonthsAgo.toISOString().slice(0, 10) + "T00:00:00", COMPANY_TZ) }, ...(opts.truckId && { truckId: opts.truckId }), ...(opts.dispatcherId && { dispatcherId: opts.dispatcherId }) },
      select: { pickupDate: true, rateCents: true, extrasCents: true },
    }),
    db.expense.findMany({ where: { date: { gte: sixMonthsAgo }, ...(opts.truckId && { truckId: opts.truckId }) }, select: { date: true, amountCents: true } }),
  ]);

  // Net Operating Profit = the same number as Reports (revenue − driver & dispatcher pay − every expense).
  const today = todayInCompanyTz();
  const from = start ? formatInTimeZone(start, COMPANY_TZ, "yyyy-MM-dd") : "2000-01-01";
  const { lines } = await getMoneyLines({ from, to: today });
  const dispatcherLoadIds = opts.dispatcherId ? new Set(loads.map((l) => l.id)) : null;
  const scoped = lines.filter((l) => (opts.truckId ? l.truckId === opts.truckId : true) && (dispatcherLoadIds ? !!l.loadId && dispatcherLoadIds.has(l.loadId) : true));
  const pnl = pnlRows(scoped);

  const revenue = loads.reduce((s, l) => s + l.rateCents + l.extrasCents, 0);
  const totalMiles = loads.reduce((s, l) => s + l.totalMiles, 0);
  const loadedMiles = loads.reduce((s, l) => s + l.loadedMiles, 0);
  const opex = expenses.reduce((s, e) => s + e.amountCents, 0);
  const fuel = expenses.filter((e) => e.category === "FUEL" || e.category === "NON_FUEL" || e.category === "REEFER_FUEL").reduce((s, e) => s + e.amountCents, 0);
  const maintenance = expenses.filter((e) => e.category === "REPAIRS_MAINTENANCE" || e.category === "TIRES").reduce((s, e) => s + e.amountCents, 0);
  const profit = pnl.net;

  const todayDay = new Date(`${formatInTimeZone(new Date(), COMPANY_TZ, "yyyy-MM-dd")}T00:00:00Z`);
  const arBalance = unpaidInvoices.reduce((s, i) => s + i.balanceCents, 0);
  const overdue = unpaidInvoices.filter((i) => i.dueDate < todayDay);

  const busyTrucks = new Set(allOpen.map((l) => l.truckId));
  const rolling = allOpen.filter((l) => l.status === "AT_PICKUP" || l.status === "IN_TRANSIT").length;
  const ready = trucks.filter((t) => t.status === "AVAILABLE" && !busyTrucks.has(t.id)).length;

  const statusCount = (s: string) => loads.filter((l) => l.status === s).length;

  // Last 6 months, in company time
  const months = Array.from({ length: 6 }, (_, i) => formatInTimeZone(addMonths(new Date(), i - 5), COMPANY_TZ, "yyyy-MM"));
  const thisMonth = months[5];
  const chart = months.map((m) => ({
    key: m,
    label: new Date(`${m}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }) + (m === thisMonth ? " (MTD)" : ""),
    revenue: chartLoads.filter((l) => formatInTimeZone(l.pickupDate, COMPANY_TZ, "yyyy-MM") === m).reduce((s, l) => s + l.rateCents + l.extrasCents, 0),
    expenses: chartExpenses.filter((e) => e.date.toISOString().slice(0, 7) === m).reduce((s, e) => s + e.amountCents, 0),
  }));

  const byUnit = trucks.map((t) => {
    const mine = loads.filter((l) => l.truckId === t.id);
    return { id: t.id, unitNumber: t.unitNumber, revenue: mine.reduce((s, l) => s + l.rateCents + l.extrasCents, 0), miles: mine.reduce((s, l) => s + l.totalMiles, 0) };
  });

  const totalLoadsAllTime = await db.load.count({ where: { status: { not: "CANCELLED" } } });
  return {
    revenue, totalMiles, loadedMiles, opex, fuel, maintenance, profit, totalLoadsAllTime,
    arBalance, overdueCount: overdue.length,
    settlementsDue: dueSettlements._sum.netCents ?? 0, settlementsDueCount: dueSettlements._count,
    rolling, ready, activeLoads: allOpen.length, totalBooked: loads.length,
    byStatus: [
      { status: "BOOKED" as const, label: "Booked / Scheduled", count: statusCount("BOOKED") },
      { status: "AT_PICKUP" as const, label: "At Pickup / Loading", count: statusCount("AT_PICKUP") },
      { status: "IN_TRANSIT" as const, label: "In Transit / Rolling", count: statusCount("IN_TRANSIT") },
      { status: "DELIVERED" as const, label: "Delivered (Pending Inv)", count: statusCount("DELIVERED") },
      { status: "INVOICED" as const, label: "Invoiced (Pending Pay)", count: statusCount("INVOICED") },
      { status: "PAID" as const, label: "Paid & Completed", count: statusCount("PAID") },
    ],
    chart,
    byUnit,
  };
}
