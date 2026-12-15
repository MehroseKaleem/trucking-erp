import "server-only";
import { formatInTimeZone } from "date-fns-tz";
import { db } from "./db";
import { COMPANY_TZ } from "./dates";
import { getMoneyLines, pnlRows, sumBy, type MoneyLine, type Range } from "./ledger";
import { NO_OWNER, lineShares, loadShares, splitAmount } from "./owners";

export type { Range };

const isFuel = (l: MoneyLine) => l.category === "FUEL" || l.category === "NON_FUEL" || l.category === "REEFER_FUEL";
const isRepair = (l: MoneyLine) => l.category === "REPAIRS_MAINTENANCE" || l.category === "TIRES";

/**
 * Company P&L for loads picked up in the range (company time) and costs dated in the range.
 * Every number here comes from the same money lines as the Dashboard and the owner P&L.
 */
export async function getReport(range: Range) {
  const { lines, loads } = await getMoneyLines(range);
  const [invoices, trucks, trailers, pairs] = await Promise.all([
    db.invoice.findMany({ where: { status: "UNPAID" }, select: { customerId: true, balanceCents: true } }),
    db.truck.findMany({ select: { id: true, unitNumber: true } }),
    db.trailer.findMany({ select: { id: true, unitNumber: true } }),
    db.truckPair.findMany({ include: { truckA: { select: { id: true, unitNumber: true } }, truckB: { select: { id: true, unitNumber: true } } } }),
  ]);

  const pnl = pnlRows(lines);
  const rowSum = (row: string) => sumBy(lines.filter((l) => l.row === row), (l) => l.amountCents);
  const driverPay = rowSum("Driver pay");
  const commission = rowSum("Dispatcher pay");
  const contractorPay = rowSum("Contractor & office pay");
  const estimatedPay = sumBy(lines.filter((l) => l.estimated), (l) => l.amountCents);
  const payRows = new Set(["Driver pay", "Dispatcher pay", "Contractor & office pay"]);
  const opex = sumBy(lines.filter((l) => l.section === "COST" && !payRows.has(l.row)), (l) => l.amountCents);
  const totalMiles = sumBy(loads, (l) => l.totalMiles);
  const loadedMiles = sumBy(loads, (l) => l.loadedMiles);

  // Monthly trend
  const months = [...new Set(lines.map((l) => l.date.slice(0, 7)))].sort();
  const monthly = months.map((m) => {
    const ls = lines.filter((l) => l.date.slice(0, 7) === m);
    const p = pnlRows(ls);
    const pay = sumBy(ls.filter((l) => payRows.has(l.row)), (l) => l.amountCents);
    return { month: m, loads: loads.filter((l) => formatInTimeZone(l.pickupDate, COMPANY_TZ, "yyyy-MM") === m).length, revenue: p.revenue, driverPay: pay, expenses: p.costs - pay, net: p.net };
  });

  // By truck: revenue minus every cost tied to the truck (driver & dispatcher pay on its loads, fuel, repairs, payments, insurance ...).
  const unitRow = (id: string, unit: string, kind: "truck" | "trailer") => {
    const ls = lines.filter((l) => (kind === "truck" ? l.truckId === id : l.trailerId === id && !l.truckId));
    const rs = loads.filter((l) => (kind === "truck" ? l.truckId === id : false));
    const revenue = sumBy(ls.filter((l) => l.section === "REVENUE"), (l) => l.amountCents);
    const pay = sumBy(ls.filter((l) => payRows.has(l.row)), (l) => l.amountCents);
    const fuel = sumBy(ls.filter((l) => l.section === "COST" && isFuel(l)), (l) => l.amountCents);
    const repairs = sumBy(ls.filter((l) => l.section === "COST" && isRepair(l)), (l) => l.amountCents);
    const costs = sumBy(ls.filter((l) => l.section === "COST"), (l) => l.amountCents);
    return { id, unit, kind, loads: rs.length, miles: sumBy(rs, (l) => l.totalMiles), revenue, driverPay: pay, fuel, repairs, other: costs - pay - fuel - repairs, contribution: revenue - costs };
  };
  const byTruck = trucks
    .map((t) => unitRow(t.id, t.unitNumber, "truck"))
    .filter((t) => t.revenue || t.contribution || t.loads)
    .sort((a, b) => a.unit.localeCompare(b.unit, undefined, { numeric: true }));
  const byTrailer = trailers.map((t) => unitRow(t.id, t.unitNumber, "trailer")).filter((t) => t.revenue || t.contribution);

  // By truck pair: totals by pair first, then each truck. Trucks not in a pair go under "Other trucks".
  const paired = new Set<string>();
  const byPair = pairs.map((p) => {
    paired.add(p.truckAId);
    paired.add(p.truckBId);
    const units = [unitRow(p.truckA.id, p.truckA.unitNumber, "truck"), unitRow(p.truckB.id, p.truckB.unitNumber, "truck")];
    return { name: `#${p.truckA.unitNumber} / #${p.truckB.unitNumber}`, units, total: addRows(units) };
  });
  const others = trucks.filter((t) => !paired.has(t.id)).map((t) => unitRow(t.id, t.unitNumber, "truck")).filter((u) => u.revenue || u.contribution || u.loads);
  if (others.length) byPair.push({ name: "Other trucks", units: others, total: addRows(others) });

  // By driver
  const drivers = new Map<string, string>();
  loads.forEach((l) => l.driver && drivers.set(l.driver.id, l.driver.name));
  const byDriver = [...drivers].map(([id, name]) => {
    const rs = loads.filter((l) => l.driverId === id);
    const rev = sumBy(rs, (l) => l.rateCents + l.extrasCents);
    return { id, name, loads: rs.length, miles: sumBy(rs, (l) => l.totalMiles), loadedMiles: sumBy(rs, (l) => l.loadedMiles), revenue: rev, pay: sumBy(rs, (l) => l.driverPay) };
  }).sort((a, b) => b.revenue - a.revenue);

  // By customer
  const customers = new Map<string, string>();
  loads.forEach((l) => customers.set(l.customer.id, l.customer.name));
  const byCustomer = [...customers].map(([id, name]) => {
    const rs = loads.filter((l) => l.customerId === id);
    const rev = sumBy(rs, (l) => l.rateCents + l.extrasCents);
    return { id, name, loads: rs.length, revenue: rev, miles: sumBy(rs, (l) => l.totalMiles), margin: rev - sumBy(rs, (l) => l.driverPay + l.commission), arBalance: sumBy(invoices.filter((i) => i.customerId === id), (i) => i.balanceCents) };
  }).sort((a, b) => b.revenue - a.revenue);

  // Lanes (state to state)
  const lane = (l: (typeof loads)[number]) => (l.stops[0] && l.stops.at(-1) ? `${l.stops[0].state} → ${l.stops.at(-1)!.state}` : "—");
  const byLane = [...new Set(loads.map(lane))].map((ln) => {
    const rs = loads.filter((l) => lane(l) === ln);
    return { lane: ln, loads: rs.length, revenue: sumBy(rs, (l) => l.rateCents + l.extrasCents), miles: sumBy(rs, (l) => l.totalMiles), examples: [...new Set(rs.map((l) => `${l.stops[0]?.city} → ${l.stops.at(-1)?.city}`))].slice(0, 2).join("; ") };
  }).sort((a, b) => b.revenue - a.revenue);

  return {
    range,
    summary: { loads: loads.length, revenue: pnl.revenue, driverPay, estimatedPay, commission, contractorPay, opex, net: pnl.net, totalMiles, loadedMiles },
    pnl,
    monthly, byTruck, byTrailer, byPair, byDriver, byCustomer, byLane,
  };
}
export type Report = Awaited<ReturnType<typeof getReport>>;

function addRows<T extends { loads: number; miles: number; revenue: number; driverPay: number; fuel: number; repairs: number; other: number; contribution: number }>(rows: T[]) {
  return rows.reduce(
    (a, r) => ({ loads: a.loads + r.loads, miles: a.miles + r.miles, revenue: a.revenue + r.revenue, driverPay: a.driverPay + r.driverPay, fuel: a.fuel + r.fuel, repairs: a.repairs + r.repairs, other: a.other + r.other, contribution: a.contribution + r.contribution }),
    { loads: 0, miles: 0, revenue: 0, driverPay: 0, fuel: 0, repairs: 0, other: 0, contribution: 0 },
  );
}

/**
 * P&L split by owner. Owner columns + "No owner assigned" always add up to the company total.
 * Optional filter to one truck / trailer, or to one owner (their units only).
 */
export async function getOwnerPnl(range: Range, filter: { truckId?: string; trailerId?: string } = {}) {
  const [{ lines: all }, shares, owners] = await Promise.all([getMoneyLines(range), loadShares(), db.owner.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } })]);
  const lines = all.filter((l) => (filter.truckId ? l.truckId === filter.truckId : true) && (filter.trailerId ? l.trailerId === filter.trailerId && !l.truckId : true));
  const pnl = pnlRows(lines);
  const cols = [...owners.map((o) => o.id), NO_OWNER];
  const matrix = new Map<string, Map<string, number>>(); // row key → owner → cents
  for (const l of lines) {
    const k = `${l.section}|${l.row}`;
    const m = matrix.get(k) ?? new Map<string, number>();
    for (const [ownerId, cents] of splitAmount(l.amountCents, lineShares(shares, l))) m.set(ownerId, (m.get(ownerId) ?? 0) + cents);
    matrix.set(k, m);
  }
  const rows = pnl.rows.map((r) => {
    const m = matrix.get(`${r.section}|${r.row}`) ?? new Map();
    return { ...r, byOwner: Object.fromEntries(cols.map((c) => [c, m.get(c) ?? 0])) as Record<string, number> };
  });
  const netByOwner = Object.fromEntries(cols.map((c) => [c, sumBy(rows, (r) => (r.section === "REVENUE" ? 1 : -1) * (r.byOwner[c] ?? 0))])) as Record<string, number>;
  const usedOwners = owners.filter((o) => rows.some((r) => r.byOwner[o.id]));
  return { range, owners: usedOwners, allOwners: owners, rows, revenue: pnl.revenue, costs: pnl.costs, net: pnl.net, netByOwner, lines };
}
export type OwnerPnl = Awaited<ReturnType<typeof getOwnerPnl>>;

/** One owner's share of every money line in the range (for the owner P&L, expense bill and weekly statement). */
export async function getOwnerStatement(ownerId: string, range: Range) {
  const [{ lines, loads }, shares, trucks, trailers] = await Promise.all([
    getMoneyLines(range), loadShares(),
    db.truck.findMany({ select: { id: true, unitNumber: true } }), db.trailer.findMany({ select: { id: true, unitNumber: true } }),
  ]);
  const unitName = (l: MoneyLine) => (l.truckId ? `Unit ${trucks.find((t) => t.id === l.truckId)?.unitNumber}` : l.trailerId ? trailers.find((t) => t.id === l.trailerId)?.unitNumber ?? "Trailer" : "Company (no unit)");
  const loadNo = new Map(loads.map((l) => [l.id, l.loadNumber]));
  const out: { date: string; row: string; section: MoneyLine["section"]; unit: string; note: string; total: number; pct: number; share: number; loadId: string | null }[] = [];
  for (const l of lines) {
    const sh = lineShares(shares, l);
    const mine = sh.filter((s) => s.ownerId === ownerId).reduce((a, s) => a + s.bps, 0);
    if (!mine) continue;
    const split = splitAmount(l.amountCents, sh);
    out.push({ date: l.date, row: l.row, section: l.section, unit: unitName(l), note: l.loadId ? loadNo.get(l.loadId) ?? l.note ?? "" : l.note ?? "", total: l.amountCents, pct: mine / 100, share: split.get(ownerId) ?? 0, loadId: l.loadId });
  }
  out.sort((a, b) => a.unit.localeCompare(b.unit, undefined, { numeric: true }) || a.date.localeCompare(b.date));
  const revenue = sumBy(out.filter((x) => x.section === "REVENUE"), (x) => x.share);
  const costs = sumBy(out.filter((x) => x.section === "COST"), (x) => x.share);
  return { lines: out, revenue, costs, net: revenue - costs };
}

/** Weekly P&L that follows the pay week (Mon–Sun), with each week's driver pay date and dispatcher pay date. */
export async function getWeeklyPnl(range: Range) {
  const { addDaysStr, weekStartOf, driverPayDate, dispatcherPayDate } = await import("./pay-schedule");
  const { lines } = await getMoneyLines(range);
  const periods = await db.payPeriod.findMany();
  const weeks = new Map<string, MoneyLine[]>();
  for (const l of lines) {
    const w = weekStartOf(l.date);
    weeks.set(w, [...(weeks.get(w) ?? []), l]);
  }
  return [...weeks.entries()].sort(([a], [b]) => b.localeCompare(a)).map(([w, ls]) => {
    const p = pnlRows(ls);
    const pp = periods.find((x) => x.weekStart.toISOString().slice(0, 10) === w);
    return { weekStart: w, weekEnd: addDaysStr(w, 6), revenue: p.revenue, costs: p.costs, net: p.net, payDate: pp?.payDate.toISOString().slice(0, 10) ?? driverPayDate(w), dispatcherPayDate: pp?.dispatcherPayDate.toISOString().slice(0, 10) ?? dispatcherPayDate(w) };
  });
}

/** Profit by load: revenue and every cost tagged with the same load (driver & dispatcher pay, expenses with that load). */
export async function getLoadProfit(range: Range) {
  const { lines, loads } = await getMoneyLines(range);
  return loads.map((l) => {
    const ls = lines.filter((x) => x.loadId === l.id);
    const p = pnlRows(ls);
    return { id: l.id, loadNumber: l.loadNumber, customer: l.customer.name, unit: l.truck?.unitNumber ?? null, miles: l.totalMiles, revenue: p.revenue, costs: p.costs, net: p.net };
  }).sort((a, b) => b.net - a.net);
}
