import "server-only";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import type { ExpenseCategory } from "@prisma/client";
import { db } from "./db";
import { COMPANY_TZ } from "./dates";
import { driverGrossCents } from "./pay";

export type Range = { from: string; to: string }; // yyyy-MM-dd, inclusive, company time

/**
 * Profitability for loads picked up in the range (company time).
 * Driver pay = settlement gross for delivered loads; for loads still moving, an estimate from the pay terms locked at dispatch.
 */
export async function getReport(range: Range) {
  const start = fromZonedTime(`${range.from}T00:00:00`, COMPANY_TZ);
  const end = fromZonedTime(`${range.to}T23:59:59.999`, COMPANY_TZ);
  const dayStart = new Date(`${range.from}T00:00:00Z`);
  const dayEnd = new Date(`${range.to}T00:00:00Z`);

  const [loads, expenses, adjustments, invoices] = await Promise.all([
    db.load.findMany({
      where: { status: { not: "CANCELLED" }, pickupDate: { gte: start, lte: end } },
      include: {
        customer: { select: { id: true, name: true } },
        driver: { select: { id: true, name: true, payMethod: true, payRate: true } },
        truck: { select: { id: true, unitNumber: true } },
        dispatcher: { select: { name: true, commissionType: true, commissionRate: true } },
        settlement: { select: { grossCents: true } },
        stops: { select: { state: true, city: true }, orderBy: { sequence: "asc" } },
      },
    }),
    db.expense.findMany({ where: { date: { gte: dayStart, lte: dayEnd } }, include: { truck: { select: { id: true, unitNumber: true } } } }),
    db.settlement.findMany({ where: { isAdjustment: true, createdAt: { gte: start, lte: end } }, select: { grossCents: true, driverId: true } }),
    db.invoice.findMany({ where: { status: "UNPAID" }, select: { customerId: true, balanceCents: true } }),
  ]);

  const rows = loads.map((l) => {
    const terms = l.lockedPayMethod && l.lockedPayRate != null ? { payMethod: l.lockedPayMethod, payRate: l.lockedPayRate } : l.driver;
    const driverPay = l.settlement ? l.settlement.grossCents : terms ? driverGrossCents(terms, l) : 0;
    const commission = !l.dispatcher ? 0
      : l.dispatcher.commissionType === "PERCENT_GROSS" ? Math.round((l.rateCents * l.dispatcher.commissionRate) / 10000)
        : l.dispatcher.commissionRate;
    const o = l.stops[0];
    const d = l.stops[l.stops.length - 1];
    return {
      l, driverPay, commission, estimated: !l.settlement && !!terms,
      month: formatInTimeZone(l.pickupDate, COMPANY_TZ, "yyyy-MM"),
      lane: o && d ? `${o.state} → ${d.state}` : "—",
    };
  });

  const sum = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0);
  const revenue = sum(rows, (r) => r.l.rateCents);
  const adjTotal = sum(adjustments, (a) => a.grossCents);
  const driverPay = sum(rows, (r) => r.driverPay) + adjTotal;
  const estimatedPay = sum(rows.filter((r) => r.estimated), (r) => r.driverPay);
  const commission = sum(rows, (r) => r.commission);
  const totalMiles = sum(rows, (r) => r.l.totalMiles);
  const loadedMiles = sum(rows, (r) => r.l.loadedMiles);

  const expenseByCat = new Map<ExpenseCategory, number>();
  for (const e of expenses) expenseByCat.set(e.category, (expenseByCat.get(e.category) ?? 0) + e.amountCents);
  const opex = sum(expenses, (e) => e.amountCents);
  const net = revenue - driverPay - commission - opex;

  // Monthly trend
  const months = [...new Set([...rows.map((r) => r.month), ...expenses.map((e) => e.date.toISOString().slice(0, 7))])].sort();
  const monthly = months.map((m) => {
    const rs = rows.filter((r) => r.month === m);
    const ex = sum(expenses.filter((e) => e.date.toISOString().slice(0, 7) === m), (e) => e.amountCents);
    const rev = sum(rs, (r) => r.l.rateCents);
    const pay = sum(rs, (r) => r.driverPay + r.commission);
    return { month: m, loads: rs.length, revenue: rev, driverPay: pay, expenses: ex, net: rev - pay - ex };
  });

  // By truck
  const truckIds = new Map<string, string>();
  rows.forEach((r) => r.l.truck && truckIds.set(r.l.truck.id, r.l.truck.unitNumber));
  expenses.forEach((e) => e.truck && truckIds.set(e.truck.id, e.truck.unitNumber));
  const byTruck = [...truckIds].map(([id, unit]) => {
    const rs = rows.filter((r) => r.l.truckId === id);
    const ex = expenses.filter((e) => e.truckId === id);
    const rev = sum(rs, (r) => r.l.rateCents);
    const miles = sum(rs, (r) => r.l.totalMiles);
    const pay = sum(rs, (r) => r.driverPay);
    const fuel = sum(ex.filter((e) => e.category === "FUEL"), (e) => e.amountCents);
    const repairs = sum(ex.filter((e) => e.category === "REPAIRS_MAINTENANCE"), (e) => e.amountCents);
    const other = sum(ex.filter((e) => e.category !== "FUEL" && e.category !== "REPAIRS_MAINTENANCE"), (e) => e.amountCents);
    return { id, unit, loads: rs.length, miles, revenue: rev, driverPay: pay, fuel, repairs, other, contribution: rev - pay - fuel - repairs - other };
  }).sort((a, b) => a.unit.localeCompare(b.unit, undefined, { numeric: true }));

  // By driver
  const drivers = new Map<string, string>();
  rows.forEach((r) => r.l.driver && drivers.set(r.l.driver.id, r.l.driver.name));
  const byDriver = [...drivers].map(([id, name]) => {
    const rs = rows.filter((r) => r.l.driverId === id);
    const rev = sum(rs, (r) => r.l.rateCents);
    const pay = sum(rs, (r) => r.driverPay) + sum(adjustments.filter((a) => a.driverId === id), (a) => a.grossCents);
    return { id, name, loads: rs.length, miles: sum(rs, (r) => r.l.totalMiles), loadedMiles: sum(rs, (r) => r.l.loadedMiles), revenue: rev, pay };
  }).sort((a, b) => b.revenue - a.revenue);

  // By customer
  const customers = new Map<string, string>();
  rows.forEach((r) => customers.set(r.l.customer.id, r.l.customer.name));
  const byCustomer = [...customers].map(([id, name]) => {
    const rs = rows.filter((r) => r.l.customerId === id);
    const rev = sum(rs, (r) => r.l.rateCents);
    const miles = sum(rs, (r) => r.l.totalMiles);
    return { id, name, loads: rs.length, revenue: rev, miles, margin: rev - sum(rs, (r) => r.driverPay + r.commission), arBalance: sum(invoices.filter((i) => i.customerId === id), (i) => i.balanceCents) };
  }).sort((a, b) => b.revenue - a.revenue);

  // Lanes (state to state)
  const laneKeys = [...new Set(rows.map((r) => r.lane))];
  const byLane = laneKeys.map((lane) => {
    const rs = rows.filter((r) => r.lane === lane);
    const rev = sum(rs, (r) => r.l.rateCents);
    const miles = sum(rs, (r) => r.l.totalMiles);
    return { lane, loads: rs.length, revenue: rev, miles, examples: [...new Set(rs.map((r) => `${r.l.stops[0]?.city} → ${r.l.stops.at(-1)?.city}`))].slice(0, 2).join("; ") };
  }).sort((a, b) => b.revenue - a.revenue);

  return {
    range,
    summary: { loads: rows.length, revenue, driverPay, estimatedPay, adjustments: adjTotal, commission, opex, net, totalMiles, loadedMiles },
    expenseByCat: [...expenseByCat].map(([category, cents]) => ({ category, cents })).sort((a, b) => b.cents - a.cents),
    monthly, byTruck, byDriver, byCustomer, byLane,
  };
}
export type Report = Awaited<ReturnType<typeof getReport>>;
