import "server-only";
import { db } from "./db";
import { fmtDay, fmtDate } from "./dates";
import { formatMoney } from "./money";
import { loadTotalCents } from "./pay";

// "Needs checking": the app compares numbers on different papers and screens and lists any difference.
// Nothing changes by itself — each item has Fix (a link) or Accept with a note.

export type CheckItem = {
  key: string;
  group: "Rate con vs load" | "Invoice vs payment" | "Factoring" | "Fuel" | "Settlement vs loads" | "Possible duplicates" | "Paid without a statement";
  title: string;
  detail: string;
  href: string;
  /** Opens the split screen: paper on one side, the record on the other. */
  review?: { recordType: string; recordId: string; documentId?: string | null };
};

const daysApart = (a: Date, b: Date) => Math.abs(Math.round((a.getTime() - b.getTime()) / 86400000));

export async function getChecks(): Promise<CheckItem[]> {
  const out: CheckItem[] = [];
  const [loads, invoices, fuelImports, payLines, paidLoose, rateCons] = await Promise.all([
    db.load.findMany({ where: { status: { not: "CANCELLED" } }, select: { id: true, loadNumber: true, rateCents: true, extrasCents: true, rateConAmountCents: true, customerId: true, brokerLoadNumber: true, pickupDate: true, stops: { select: { city: true }, orderBy: { sequence: "asc" } } } }),
    db.invoice.findMany({ include: { payments: true, load: { select: { loadNumber: true } }, customer: { select: { name: true } } } }),
    db.fuelImport.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
    db.payLine.findMany({ where: { kind: "LOAD", loadId: { not: null } }, include: { load: { select: { loadNumber: true, rateCents: true, extrasCents: true } }, statement: { select: { id: true, number: true } } } }),
    db.settlement.findMany({ where: { status: "PAID", statementId: null }, include: { driver: { select: { name: true } }, load: { select: { loadNumber: true } } } }),
    db.document.findMany({ where: { entityType: "Load", category: "Rate Confirmation" }, select: { id: true, entityId: true } }),
  ]);

  // Rate con amount vs. load amount. Example: rate con $2,800, load $2,500 → listed.
  for (const l of loads) {
    if (l.rateConAmountCents == null) continue;
    const total = loadTotalCents(l);
    if (l.rateConAmountCents !== total) {
      const doc = rateCons.find((d) => d.entityId === l.id);
      out.push({
        key: `rc-${l.id}-${l.rateConAmountCents}-${total}`, group: "Rate con vs load",
        title: `${l.loadNumber}: rate con ${formatMoney(l.rateConAmountCents)} | load ${formatMoney(total)}`,
        detail: `Differs by ${formatMoney(Math.abs(l.rateConAmountCents - total))}.`,
        href: `/loads?open=${l.id}`, review: { recordType: "Load", recordId: l.id, documentId: doc?.id },
      });
    }
  }

  // Invoice vs. payment received. Example: invoice $2,800, broker paid $2,600 → "short $200".
  for (const i of invoices) {
    const paid = i.payments.reduce((s, p) => s + p.amountCents, 0);
    if (paid > 0 && paid < i.amountCents && !i.factored) {
      out.push({ key: `short-${i.id}-${paid}`, group: "Invoice vs payment", title: `${i.number} (${i.customer.name}): invoice ${formatMoney(i.amountCents)}, paid ${formatMoney(paid)}`, detail: `Short ${formatMoney(i.amountCents - paid)}.`, href: `/accounting?open=${i.id}`, review: { recordType: "Invoice", recordId: i.id } });
    }
    if (paid > i.amountCents) out.push({ key: `over-${i.id}-${paid}`, group: "Invoice vs payment", title: `${i.number}: paid ${formatMoney(paid)} on a ${formatMoney(i.amountCents)} invoice`, detail: `Over-paid by ${formatMoney(paid - i.amountCents)}.`, href: `/accounting?open=${i.id}` });
  }

  // Factoring fee vs. the factoring % (and the factor's statement).
  const feeExpenses = await db.expense.findMany({ where: { category: "FACTORING_FEES" } });
  for (const i of invoices.filter((x) => x.factored)) {
    const expected = i.factorFeeCents ?? Math.round((i.amountCents * (10000 - (i.factorAdvBps ?? 10000))) / 10000);
    const linked = feeExpenses.filter((e) => e.sourceId === i.id || e.description.includes(i.number) || e.description.includes(i.load.loadNumber));
    const booked = linked.reduce((s, e) => s + e.amountCents, 0);
    if (booked !== expected) {
      out.push({ key: `fee-${i.id}-${booked}-${expected}`, group: "Factoring", title: `${i.number}: factoring fee booked ${formatMoney(booked)}, should be ${formatMoney(expected)}`, detail: `The invoice says ${((i.factorAdvBps ?? 0) / 100).toFixed(0)}% advance → fee ${formatMoney(expected)}. Fix: open the invoice → Factoring → Save (the fee expense is corrected).`, href: `/accounting?open=${i.id}`, review: { recordType: "Invoice", recordId: i.id } });
    }
    if (i.status === "UNPAID") out.push({ key: `factor-unpaid-${i.id}`, group: "Factoring", title: `${i.number} is factored but still shows as unpaid`, detail: "A factored invoice shows as paid by the factor. Open it → Factoring → Save.", href: `/accounting?open=${i.id}` });
  }

  // Fuel card statement total vs. fuel entries vs. Expenses.
  for (const f of fuelImports) {
    const purchases = await db.fuelPurchase.findMany({ where: { importId: f.id }, select: { totalCents: true, expenseId: true } });
    const entries = purchases.reduce((s, p) => s + p.totalCents, 0);
    const exps = purchases.length ? await db.expense.aggregate({ where: { id: { in: purchases.map((p) => p.expenseId).filter(Boolean) as string[] } }, _sum: { amountCents: true } }) : { _sum: { amountCents: 0 } };
    const skippedNote = f.skippedCount ? ` (${f.skippedCount} line(s) were already saved before)` : "";
    if (entries !== f.totalCents - 0 && f.skippedCount === 0) out.push({ key: `fs-${f.id}-${entries}`, group: "Fuel", title: `Fuel file ${f.fileName}: statement ${formatMoney(f.totalCents)} | fuel entries ${formatMoney(entries)}`, detail: `Differs by ${formatMoney(Math.abs(f.totalCents - entries))}${skippedNote}.`, href: "/fuel", review: { recordType: "FuelImport", recordId: f.id, documentId: f.documentId } });
    if ((exps._sum.amountCents ?? 0) !== entries) out.push({ key: `fe-${f.id}-${exps._sum.amountCents}`, group: "Fuel", title: `Fuel file ${f.fileName}: fuel entries ${formatMoney(entries)} | Expenses ${formatMoney(exps._sum.amountCents ?? 0)}`, detail: "Every fuel entry must have its expense.", href: "/fuel" });
  }
  const orphanFuel = await db.fuelPurchase.findMany({ where: { OR: [{ expenseId: null }] }, select: { id: true, location: true, totalCents: true, date: true } });
  for (const f of orphanFuel) out.push({ key: `fnoexp-${f.id}`, group: "Fuel", title: `Fuel receipt ${formatMoney(f.totalCents)} at ${f.location} (${fmtDay(f.date)}) has no expense`, detail: "Open it and save — the expense is created.", href: `/fuel?open=${f.id}` });

  // Settlement vs. the loads on it. Example: load $2,800 × 26% = $728, settlement shows $650 → listed.
  for (const pl of payLines) {
    if (!pl.load || !pl.rateText?.endsWith("%")) continue;
    const pct = Number(pl.rateText.replace("%", ""));
    const total = loadTotalCents(pl.load);
    const expected = Math.round((total * pct) / 100);
    if (Math.abs(expected - pl.amountCents) > 1) {
      out.push({ key: `st-${pl.id}-${pl.amountCents}-${expected}`, group: "Settlement vs loads", title: `${pl.statement.number}: ${pl.load.loadNumber} ${formatMoney(total)} × ${pct}% = ${formatMoney(expected)}, statement shows ${formatMoney(pl.amountCents)}`, detail: `Differs by ${formatMoney(Math.abs(expected - pl.amountCents))}.`, href: `/settlements?open=${pl.statement.id}`, review: { recordType: "PayStatement", recordId: pl.statement.id } });
    }
  }

  // Every paid load must be on a statement.
  const byDriver = new Map<string, typeof paidLoose>();
  paidLoose.forEach((s) => byDriver.set(s.driverId, [...(byDriver.get(s.driverId) ?? []), s]));
  for (const [, rows] of byDriver) {
    out.push({ key: `loose-${rows.map((r) => r.id).join("-")}`, group: "Paid without a statement", title: `${rows[0].driver.name}: ${rows.map((r) => r.load?.loadNumber ?? "adjustment").join(", ")} paid but on no statement`, detail: "Put them on a statement (Pay Statements → Loads due).", href: "/settlements?tab=loads" });
  }

  out.push(...(await possibleDuplicates()));

  const resolved = await db.checkResolution.findMany({ select: { key: true } });
  const done = new Set(resolved.map((r) => r.key));
  return out.filter((c) => !done.has(c.key));
}

/** Duplicates already in the system (old data), so the office can fix them. Nothing is deleted by itself. */
export async function possibleDuplicates(): Promise<CheckItem[]> {
  const out: CheckItem[] = [];
  const dup = (key: string, title: string, detail: string, href: string) => out.push({ key: `dup-${key}`, group: "Possible duplicates", title, detail, href });

  // Cash advances / adjustments: same person + same amount within 7 days (Tyrone's two −$200 advances).
  const [advances, adjustments, users] = await Promise.all([
    db.advance.findMany({ where: { voided: false }, include: { driver: { select: { name: true } }, dispatcher: { select: { name: true } }, teamMember: { select: { name: true } } }, orderBy: { date: "asc" } }),
    db.settlement.findMany({ where: { isAdjustment: true }, include: { driver: { select: { name: true } } }, orderBy: { createdAt: "asc" } }),
    db.user.findMany({ select: { id: true, name: true } }),
  ]);
  const adjAudits = await db.auditLog.findMany({ where: { entityId: { in: adjustments.map((a) => a.id) }, action: "SETTLEMENT_ADJUSTED" }, select: { entityId: true, userId: true } });
  const who = (id: string | null | undefined) => users.find((u) => u.id === id)?.name ?? "someone";
  for (let i = 0; i < adjustments.length; i++) for (let j = i + 1; j < adjustments.length; j++) {
    const a = adjustments[i], b = adjustments[j];
    if (a.driverId === b.driverId && a.grossCents === b.grossCents && daysApart(a.createdAt, b.createdAt) <= 7) {
      dup(`adj-${a.id}-${b.id}`, `${a.driver.name}: two ${formatMoney(a.grossCents)} adjustments`, `${fmtDate(a.createdAt)} (by ${who(adjAudits.find((x) => x.entityId === a.id)?.userId)}) and ${fmtDate(b.createdAt)} (by ${who(adjAudits.find((x) => x.entityId === b.id)?.userId)}). Check whether it was entered twice.`, "/settlements?tab=loads");
    }
  }
  for (let i = 0; i < advances.length; i++) for (let j = i + 1; j < advances.length; j++) {
    const a = advances[i], b = advances[j];
    const pa = a.driverId ?? a.dispatcherId ?? a.teamMemberId, pb = b.driverId ?? b.dispatcherId ?? b.teamMemberId;
    if (pa === pb && a.kind === b.kind && a.amountCents === b.amountCents && daysApart(a.date, b.date) <= 7) {
      const name = a.driver?.name ?? a.dispatcher?.name ?? a.teamMember?.name;
      dup(`adv-${a.id}-${b.id}`, `${name}: two ${formatMoney(a.amountCents)} ${a.kind === "ADVANCE" ? "cash advances" : "reimbursements"}`, `${fmtDay(a.date)} (by ${who(a.createdById)}) and ${fmtDay(b.date)} (by ${who(b.createdById)}).`, `/advances?open=${b.id}`);
    }
  }

  // Fuel purchases: same date + truck + amount + kind (+ card last 4).
  const fuel = await db.fuelPurchase.groupBy({ by: ["date", "truckId", "trailerId", "totalCents", "kind"], _count: true, having: { totalCents: { _count: { gt: 1 } } } });
  for (const g of fuel) dup(`fuel-${g.date.toISOString()}-${g.truckId ?? g.trailerId}-${g.totalCents}`, `${g._count} fuel purchases of ${formatMoney(g.totalCents)} on ${fmtDay(g.date)} for the same unit`, "Same date, unit, amount and kind.", "/fuel");

  // Expenses: same date + payee + amount + truck (not counting the fuel / maintenance copies).
  const exps = await db.expense.groupBy({ by: ["date", "payee", "amountCents", "truckId"], where: { source: null }, _count: true, having: { amountCents: { _count: { gt: 1 } } } });
  for (const g of exps) dup(`exp-${g.date.toISOString()}-${g.payee}-${g.amountCents}-${g.truckId}`, `${g._count} expenses of ${formatMoney(g.amountCents)} to ${g.payee} on ${fmtDay(g.date)}`, "Same date, payee, amount and truck.", `/expenses`);

  // Maintenance: same unit + date + service type + cost.
  const maint = await db.maintenanceRecord.groupBy({ by: ["truckId", "trailerId", "date", "type", "costCents"], _count: true, having: { costCents: { _count: { gt: 1 } } } });
  for (const g of maint) dup(`m-${g.truckId ?? g.trailerId}-${g.date.toISOString()}-${g.type}-${g.costCents}`, `${g._count} “${g.type}” services of ${formatMoney(g.costCents)} on ${fmtDay(g.date)} for the same unit`, "Same unit, date, type and cost.", "/maintenance");

  // Loads: same broker load #, or same broker + pickup day + pickup / delivery city + rate.
  const loads = await db.load.findMany({ where: { status: { not: "CANCELLED" } }, select: { id: true, loadNumber: true, customerId: true, brokerLoadNumber: true, rateCents: true, pickupDate: true, stops: { select: { city: true }, orderBy: { sequence: "asc" } } } });
  const seen = new Map<string, (typeof loads)[number]>();
  for (const l of loads) {
    const keys = [l.brokerLoadNumber ? `b:${l.customerId}:${l.brokerLoadNumber.toLowerCase()}` : null, `r:${l.customerId}:${fmtDate(l.pickupDate)}:${l.stops[0]?.city.toLowerCase()}:${l.stops.at(-1)?.city.toLowerCase()}:${l.rateCents}`].filter(Boolean) as string[];
    for (const k of keys) {
      const other = seen.get(k);
      if (other) dup(`load-${other.id}-${l.id}`, `${other.loadNumber} and ${l.loadNumber} look like the same load`, k.startsWith("b:") ? "Same broker load number." : "Same broker, pickup date, cities and rate.", `/loads?open=${l.id}`);
      else seen.set(k, l);
    }
  }

  // Payments: same invoice + amount + reference.
  const pays = await db.invoicePayment.groupBy({ by: ["invoiceId", "amountCents", "reference"], _count: true, having: { amountCents: { _count: { gt: 1 } } } });
  for (const g of pays) dup(`pay-${g.invoiceId}-${g.amountCents}-${g.reference}`, `${g._count} payments of ${formatMoney(g.amountCents)} on the same invoice${g.reference ? ` (ref ${g.reference})` : ""}`, "Same invoice, amount and reference.", `/accounting?open=${g.invoiceId}`);

  // Documents: same category + same record + same expiration date.
  const docs = await db.document.groupBy({ by: ["category", "entityType", "entityId", "expiresAt"], where: { expiresAt: { not: null } }, _count: true, having: { category: { _count: { gt: 1 } } } });
  for (const g of docs) dup(`doc-${g.category}-${g.entityId}-${g.expiresAt?.toISOString()}`, `${g._count} “${g.category}” papers with the same expiration date (${fmtDay(g.expiresAt)})`, `${g.entityType} record.`, "/documents");

  // People and equipment: same CDL / email / phone; same unit #, VIN or plate; same MC #; same policy #.
  const drivers = await db.driver.findMany({ select: { id: true, name: true, cdlNumber: true, email: true, phone: true } });
  for (let i = 0; i < drivers.length; i++) for (let j = i + 1; j < drivers.length; j++) {
    const a = drivers[i], b = drivers[j];
    const same = a.cdlNumber.toLowerCase() === b.cdlNumber.toLowerCase() ? "CDL number" : a.email && a.email.toLowerCase() === b.email?.toLowerCase() ? "email" : a.phone.replace(/\D/g, "").length >= 7 && a.phone.replace(/\D/g, "") === b.phone.replace(/\D/g, "") ? "phone" : null;
    if (same) dup(`drv-${a.id}-${b.id}`, `${a.name} and ${b.name} have the same ${same}`, "Same person entered twice?", `/drivers?open=${b.id}`);
  }
  const trucks = await db.truck.findMany({ select: { id: true, unitNumber: true, plate: true } });
  for (let i = 0; i < trucks.length; i++) for (let j = i + 1; j < trucks.length; j++) {
    if (trucks[i].plate && trucks[i].plate?.toLowerCase() === trucks[j].plate?.toLowerCase()) dup(`trk-${trucks[i].id}-${trucks[j].id}`, `Unit ${trucks[i].unitNumber} and Unit ${trucks[j].unitNumber} have the same plate`, `Plate ${trucks[i].plate}.`, `/trucks?open=${trucks[j].id}`);
  }
  const custs = await db.customer.groupBy({ by: ["mcNumber"], where: { mcNumber: { not: null } }, _count: true, having: { mcNumber: { _count: { gt: 1 } } } });
  for (const g of custs) dup(`mc-${g.mcNumber}`, `${g._count} brokers / shippers with MC #${g.mcNumber}`, "Same MC number.", "/customers");
  return out;
}
