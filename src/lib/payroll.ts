import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { formatBps, formatMoney } from "./money";
import { fmtDay } from "./dates";
import { loadTotalCents } from "./pay";
import { monthLabel } from "./recurring";

type Tx = Prisma.TransactionClient | typeof db;

export type PayeeType = "DRIVER" | "DISPATCHER" | "CONTRACTOR";
export type DraftLine = {
  kind: string; description: string; amountCents: number;
  loadId?: string | null; settlementId?: string | null; advanceId?: string | null;
  quantity?: number | null; rateText?: string | null; baseCents?: number | null;
  /** Suggested but not ticked (e.g. a load from another week). */
  optional?: boolean;
};

export function payeeWhere(type: PayeeType, id: string) {
  return type === "DRIVER" ? { driverId: id } : type === "DISPATCHER" ? { dispatcherId: id } : { teamMemberId: id };
}

export async function payeeInfo(tx: Tx, type: PayeeType, id: string) {
  if (type === "DRIVER") {
    const d = await tx.driver.findUniqueOrThrow({ where: { id }, select: { name: true, taxId: true, address: true, payMethod: true, payRate: true } });
    return { name: d.name, taxId: d.taxId, address: d.address };
  }
  if (type === "DISPATCHER") {
    const d = await tx.dispatcher.findUniqueOrThrow({ where: { id }, select: { name: true, taxId: true, address: true } });
    return { name: d.name, taxId: d.taxId, address: d.address };
  }
  const t = await tx.teamMember.findUniqueOrThrow({ where: { id }, select: { name: true, taxId: true, address: true } });
  return { name: t.name, taxId: t.taxId, address: t.address };
}

/** What is still owed on an advance (or whether a reimbursement was already paid). */
export async function openAdvances(tx: Tx, type: PayeeType, id: string) {
  const advances = await tx.advance.findMany({
    where: { ...payeeWhere(type, id), voided: false },
    orderBy: { date: "asc" },
    include: { lines: { select: { amountCents: true } } },
  });
  return advances
    .map((a) => {
      const repaid = a.lines.reduce((s, l) => s + Math.abs(l.amountCents), 0);
      return { ...a, balanceCents: Math.max(0, a.amountCents - repaid) };
    })
    .filter((a) => a.balanceCents > 0);
}

/**
 * Suggested lines for a pay statement.
 * Driver: each load × the driver's % (load total includes extra pay), adjustments, reimbursements at 100%, cash advance repayments.
 * Dispatcher: commission on loads they dispatched that week. Contractor: fixed monthly / weekly amount, or hours.
 * Nothing else is ever taken out of a driver's pay.
 */
export async function draftLines(tx: Tx, type: PayeeType, id: string, period: { start: Date; end: Date }): Promise<DraftLine[]> {
  const lines: DraftLine[] = [];
  const inWeek = (d: Date | null) => !!d && d >= period.start && d < new Date(period.end.getTime() + 86400000 + 12 * 3600000);
  if (type === "DRIVER") {
    const due = await tx.settlement.findMany({
      where: { driverId: id, status: "DUE", statementId: null },
      orderBy: { createdAt: "asc" },
      include: { load: { select: { id: true, loadNumber: true, pickupDate: true, rateCents: true, extrasCents: true, stops: { select: { city: true, state: true }, orderBy: { sequence: "asc" } } } } },
    });
    for (const s of due) {
      if (s.isAdjustment || !s.load) {
        lines.push({ kind: s.grossCents >= 0 ? "EXTRA" : "DEDUCTION", description: `Adjustment: ${s.memo ?? ""}`.trim(), amountCents: s.grossCents, settlementId: s.id });
        continue;
      }
      const total = loadTotalCents(s.load);
      const lane = s.load.stops.length ? `${s.load.stops[0].city} → ${s.load.stops.at(-1)!.city}` : "";
      const terms = s.payMethod === "PERCENT_GROSS" ? `${formatBps(s.payRate)} of ${formatMoney(total)}` : s.payMethod === "FLAT_PER_LOAD" ? "flat" : `${s.miles} mi × ${formatMoney(s.payRate)}`;
      lines.push({
        kind: "LOAD", description: `${s.load.loadNumber} ${lane} (${terms})`, amountCents: s.grossCents, loadId: s.load.id, settlementId: s.id,
        rateText: s.payMethod === "PERCENT_GROSS" ? formatBps(s.payRate) : null, baseCents: total,
        // Pay week = the week of the pickup date. Loads from other weeks are listed but not ticked.
        optional: !inWeek(s.load.pickupDate),
      });
    }
  }
  if (type === "DISPATCHER") {
    const d = await tx.dispatcher.findUniqueOrThrow({ where: { id } });
    const already = await tx.payLine.findMany({ where: { kind: "COMMISSION", statement: { dispatcherId: id } }, select: { loadId: true } });
    const paid = new Set(already.map((l) => l.loadId));
    const loads = await tx.load.findMany({
      where: { dispatcherId: id, status: { notIn: ["CANCELLED", "AVAILABLE"] }, pickupDate: { lte: new Date(period.end.getTime() + 36 * 3600000) } },
      orderBy: { pickupDate: "asc" },
    });
    for (const l of loads) {
      if (paid.has(l.id)) continue;
      const total = loadTotalCents(l);
      const amt = d.commissionType === "PERCENT_GROSS" ? Math.round((total * d.commissionRate) / 10000) : d.commissionRate;
      lines.push({
        kind: "COMMISSION", description: `${l.loadNumber} commission (${d.commissionType === "PERCENT_GROSS" ? `${formatBps(d.commissionRate)} of ${formatMoney(total)}` : "flat"})`,
        amountCents: amt, loadId: l.id, baseCents: total, rateText: d.commissionType === "PERCENT_GROSS" ? formatBps(d.commissionRate) : null, optional: !inWeek(l.pickupDate),
      });
    }
  }
  if (type === "CONTRACTOR") {
    const t = await tx.teamMember.findUniqueOrThrow({ where: { id } });
    const month = period.start.toISOString().slice(0, 7);
    if (t.payType === "HOURLY") lines.push({ kind: "HOURS", description: `Hours ${fmtDay(period.start)} – ${fmtDay(period.end)}`, amountCents: 0, quantity: 0, rateText: `${formatMoney(t.payAmountCents)}/hr` });
    else if (t.payType === "WEEKLY") lines.push({ kind: "FLAT", description: `Weekly pay ${fmtDay(period.start)} – ${fmtDay(period.end)}`, amountCents: t.payAmountCents });
    else lines.push({ kind: "FLAT", description: `${monthLabel(month)} monthly pay`, amountCents: t.payAmountCents });
  }
  // Reimbursements (money owed to the person) at 100%, and cash advance repayments.
  for (const a of await openAdvances(tx, type, id)) {
    if (a.kind === "REIMBURSEMENT") {
      lines.push({ kind: "REIMBURSEMENT", description: `Reimbursement: ${a.note ?? a.method} (${fmtDay(a.date)})`, amountCents: a.balanceCents, advanceId: a.id });
    } else {
      const take = a.repayMode === "FIXED" && a.repayPerCents ? Math.min(a.repayPerCents, a.balanceCents) : a.balanceCents;
      lines.push({
        kind: "ADVANCE_REPAYMENT",
        description: `Cash advance repayment (${fmtDay(a.date)} ${a.method}${a.reference ? ` #${a.reference}` : ""}) — balance left ${formatMoney(a.balanceCents - take)}`,
        amountCents: -take, advanceId: a.id,
      });
    }
  }
  return lines;
}

/** Totals kept on the statement for quick lists; the lines are the source of truth. */
export function statementTotals(lines: { kind: string; amountCents: number }[]) {
  const sum = (k: string[]) => lines.filter((l) => k.includes(l.kind)).reduce((s, l) => s + l.amountCents, 0);
  return {
    grossCents: sum(["LOAD", "EXTRA", "HOURS", "FLAT", "COMMISSION"]),
    bonusCents: sum(["BONUS"]),
    reimbursementCents: sum(["REIMBURSEMENT"]),
    cashAdvanceCents: -sum(["ADVANCE_REPAYMENT"]),
    otherDeductCents: -sum(["DEDUCTION"]),
    fuelCardCents: 0,
    loadAdvanceCents: 0,
    netCents: lines.reduce((s, l) => s + l.amountCents, 0),
  };
}
