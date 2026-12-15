"use server";

import { randomInt } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission, AuthError, getCurrentUser, type CurrentUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { dollarsToCents, formatMoney } from "@/lib/money";
import { fmtDay, fromDateInput, fromDateTimeInput, todayInCompanyTz } from "@/lib/dates";
import { statementNumber } from "@/lib/pay-schedule";
import { draftLines, payeeInfo, payeeWhere, statementTotals, type DraftLine, type PayeeType } from "@/lib/payroll";
import { auditOverride, guardDuplicate, type DuplicateHit } from "@/lib/duplicates";
import { type ActionResult, RuleError, dateStr, fail, invalid, revalidateAll } from "@/lib/action-utils";

type Tx = Prisma.TransactionClient;

// ───────────────────────────── Payment details ─────────────────────────────

const PAY_METHODS = { DIRECT_DEPOSIT: "DIR-DEP", ACH: "ACH", CHECK: "CHK", CASH: "CASH", ZELLE: "ZELLE" } as const;

const paymentSchema = z.object({
  paidOn: dateStr("Payment date"),
  method: z.enum(["DIRECT_DEPOSIT", "ACH", "CHECK", "CASH", "ZELLE"]),
  reference: z.string().trim().max(40).optional(),
});
export type PaymentInput = z.input<typeof paymentSchema>;

function paymentDetails(input: PaymentInput) {
  const v = paymentSchema.parse(input);
  if (v.paidOn > todayInCompanyTz()) throw new RuleError("Payment date can't be in the future.");
  return {
    paidAt: fromDateTimeInput(`${v.paidOn}T12:00`), // midday, company time — keeps the calendar day stable
    ref: v.reference || `${PAY_METHODS[v.method]}-${randomInt(1000, 10000)}`,
  };
}

async function markSettlementsPaid(tx: Tx, user: CurrentUser, ids: string[], paidAt: Date, ref: string) {
  if (!ids.length) return [];
  const rows = await tx.settlement.findMany({ where: { id: { in: ids } }, include: { load: { select: { loadNumber: true } }, driver: { select: { name: true } } } });
  // Guarded update: only rows still Due get paid; a paid settlement is never modified again.
  const res = await tx.settlement.updateMany({ where: { id: { in: ids }, status: "DUE" }, data: { status: "PAID", paidAt, paidById: user.id, paymentRef: ref } });
  if (res.count !== ids.length) throw new RuleError("Some of these loads were already paid. Refresh and try again.");
  for (const s of rows) {
    await audit(tx, {
      userId: user.id, action: "SETTLEMENT_PAID", entityType: "Settlement", entityId: s.id,
      summary: `Paid ${s.driver.name} ${formatMoney(s.netCents)} for ${s.load?.loadNumber ?? "adjustment"} (${ref})`,
      details: { netCents: s.netCents, paymentRef: ref },
    });
  }
  return rows;
}

// ───────────────────────────── Adjustments ─────────────────────────────

const adjustmentSchema = z.object({
  settlementId: z.string().min(1),
  amount: z.string().trim().refine((v) => {
    const c = dollarsToCents(v);
    return Number.isFinite(c) && c !== 0 && Math.abs(c) <= 10_000_000;
  }, "Enter a non-zero amount up to ±$100,000 (negative to deduct)"),
  memo: z.string().trim().min(3, "Explain the correction").max(300),
  duplicateReason: z.string().trim().max(300).optional(),
});
export type AdjustmentInput = z.input<typeof adjustmentSchema>;

/** Correct a paid load with a new Due adjustment; it goes on the driver's next pay statement. The paid record is never edited. */
export async function createAdjustment(input: AdjustmentInput): Promise<ActionResult> {
  try {
    const user = await assertPermission("settlements:create");
    const parsed = adjustmentSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    const cents = dollarsToCents(v.amount);
    const orig = await db.settlement.findUniqueOrThrow({ where: { id: v.settlementId }, include: { load: { select: { loadNumber: true } }, driver: { select: { name: true } } } });
    // Same person + same amount within 7 days → probably entered twice.
    const week = new Date(Date.now() - 7 * 86400000);
    const same = await db.settlement.findFirst({ where: { driverId: orig.driverId, isAdjustment: true, grossCents: cents, createdAt: { gte: week } }, select: { id: true, createdAt: true } });
    const by = same ? await db.auditLog.findFirst({ where: { entityId: same.id }, include: { user: { select: { name: true } } } }) : null;
    const hit: DuplicateHit | null = same ? { message: `${orig.driver.name} already has a ${formatMoney(cents)} adjustment on ${fmtDay(same.createdAt)}${by?.user ? ` (entered by ${by.user.name})` : ""}.`, href: `/settlements?tab=loads&q=${encodeURIComponent(orig.driver.name)}`, entityType: "Settlement", entityId: same.id } : null;
    const reason = guardDuplicate(hit, v.duplicateReason);
    await db.$transaction(async (tx) => {
      const adj = await tx.settlement.create({
        data: {
          driverId: orig.driverId, miles: 0, payMethod: orig.payMethod, payRate: 0,
          grossCents: cents, advanceCents: 0, netCents: cents, status: "DUE",
          isAdjustment: true, adjustsId: orig.id, memo: v.memo,
        },
      });
      await audit(tx, {
        userId: user.id, action: "SETTLEMENT_ADJUSTED", entityType: "Settlement", entityId: adj.id,
        summary: `Adjustment ${formatMoney(cents)} for ${orig.driver.name} on ${orig.load?.loadNumber ?? "earlier adjustment"}: ${v.memo}`,
        details: { adjustsId: orig.id, cents },
      });
      await auditOverride(tx, user, reason, { entityType: "Settlement", entityId: adj.id, label: "adjustment" }, hit);
    });
    revalidateAll();
    return { ok: true, message: `Adjustment of ${formatMoney(cents)} added. It goes on ${orig.driver.name}'s next pay statement.` };
  } catch (e) {
    return fail(e);
  }
}

// ───────────────────────────── Pay statements ─────────────────────────────

const payeeSchema = z.object({ payeeType: z.enum(["DRIVER", "DISPATCHER", "CONTRACTOR"]), payeeId: z.string().min(1, "Choose who is being paid") });

async function assertCanPay(user: CurrentUser, payeeType: PayeeType, payeeId: string) {
  if (can(user.role, "settlements:create")) return;
  // A dispatcher can prepare their own weekly dispatcher settlement.
  if (can(user.role, "settlements:own") && payeeType === "DISPATCHER" && user.dispatcherId === payeeId) return;
  throw new AuthError("Your role does not allow this.");
}

/** Suggested lines for a person and period (loads × %, adjustments, reimbursements, advance repayments, monthly amount). */
export async function draftStatement(input: z.input<typeof payeeSchema> & { periodStart: string; periodEnd: string }): Promise<ActionResult<{ lines: DraftLine[]; name: string }>> {
  try {
    const user = await getCurrentUser();
    if (!user) throw new AuthError("You are signed out.");
    const v = payeeSchema.parse(input);
    await assertCanPay(user, v.payeeType, v.payeeId);
    const lines = await draftLines(db, v.payeeType, v.payeeId, { start: fromDateInput(input.periodStart), end: fromDateInput(input.periodEnd) });
    const info = await payeeInfo(db, v.payeeType, v.payeeId);
    return { ok: true, data: { lines, name: info.name } };
  } catch (e) {
    return fail(e);
  }
}

const lineSchema = z.object({
  kind: z.enum(["LOAD", "EXTRA", "BONUS", "REIMBURSEMENT", "ADVANCE_REPAYMENT", "DEDUCTION", "HOURS", "FLAT", "COMMISSION"]),
  description: z.string().trim().min(1, "Describe the line").max(300),
  amount: z.string().trim().refine((v) => Number.isFinite(dollarsToCents(v)) && Math.abs(dollarsToCents(v)) <= 10_000_000, "Enter an amount"),
  loadId: z.string().nullish(),
  settlementId: z.string().nullish(),
  advanceId: z.string().nullish(),
  quantity: z.string().nullish(),
  rateText: z.string().nullish(),
  baseCents: z.number().nullish(),
});

const statementSchema = payeeSchema
  .extend({
    periodStart: dateStr("Period start"),
    periodEnd: dateStr("Period end"),
    payDate: dateStr("Pay date"),
    lines: z.array(lineSchema).min(1, "Add at least one line"),
    finalPayment: z.boolean().optional(),
    notes: z.string().trim().max(1000).optional(),
    duplicateReason: z.string().trim().max(300).optional(),
  })
  .refine((v) => v.periodEnd >= v.periodStart, { path: ["periodEnd"], message: "End must be on or after start" });
export type StatementInput = z.input<typeof statementSchema>;
export type StatementLineInput = z.input<typeof lineSchema>;

async function uniqueNumber(tx: Tx, base: string) {
  let n = base;
  for (let i = 2; await tx.payStatement.findUnique({ where: { number: n }, select: { id: true } }); i++) n = `${base}-${i}`;
  return n;
}

/** Create a pay statement. The statement is the one place pay is decided: every line carries over to earnings, "Paid", Reports and the owner P&L. */
export async function createStatement(input: StatementInput): Promise<ActionResult<{ id: string; number: string }>> {
  try {
    const user = await getCurrentUser();
    if (!user) throw new AuthError("You are signed out.");
    const parsed = statementSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    await assertCanPay(user, v.payeeType, v.payeeId);
    const lines = v.lines.map((l, i) => {
      let cents = dollarsToCents(l.amount);
      // Repayments and deductions always reduce pay; everything else adds.
      if (l.kind === "ADVANCE_REPAYMENT" || l.kind === "DEDUCTION") cents = -Math.abs(cents);
      else if (l.kind !== "EXTRA") cents = Math.abs(cents);
      return { ...l, amountCents: cents, sortOrder: i };
    });
    const totals = statementTotals(lines);
    if (totals.netCents < 0) throw new RuleError(`Repayments are more than the earnings by ${formatMoney(-totals.netCents)}. Lower the repayment amount.`);

    // Duplicates: the same load paid twice to the same person, or two statements for the same person and pay week.
    const where = payeeWhere(v.payeeType, v.payeeId);
    const loadIds = lines.map((l) => l.loadId).filter(Boolean) as string[];
    const paidTwice = loadIds.length
      ? await db.payLine.findFirst({ where: { loadId: { in: loadIds }, kind: { in: ["LOAD", "COMMISSION"] }, statement: where }, include: { statement: { select: { id: true, number: true } }, load: { select: { loadNumber: true } } } })
      : null;
    const sameWeek = await db.payStatement.findFirst({ where: { ...where, periodStart: fromDateInput(v.periodStart), finalPayment: false }, select: { id: true, number: true } });
    const hit: DuplicateHit | null = paidTwice
      ? { message: `${paidTwice.load?.loadNumber} is already paid to this person on ${paidTwice.statement.number}.`, href: `/settlements?open=${paidTwice.statement.id}`, entityType: "PayStatement", entityId: paidTwice.statement.id }
      : sameWeek
        ? { message: `${sameWeek.number} already covers this person for the pay week starting ${fmtDay(fromDateInput(v.periodStart))}.`, href: `/settlements?open=${sameWeek.id}`, entityType: "PayStatement", entityId: sameWeek.id }
        : null;
    const reason = guardDuplicate(hit, v.duplicateReason);

    const out = await db.$transaction(async (tx) => {
      const info = await payeeInfo(tx, v.payeeType, v.payeeId);
      // A load's pay must still be due and belong to this driver.
      const settlementIds = lines.map((l) => l.settlementId).filter(Boolean) as string[];
      if (settlementIds.length) {
        const rows = await tx.settlement.findMany({ where: { id: { in: settlementIds } } });
        if (rows.length !== settlementIds.length || rows.some((r) => r.driverId !== v.payeeId || r.status !== "DUE" || r.statementId)) {
          throw new RuleError("Some loads are already paid or on another statement. Refresh and try again.");
        }
      }
      const number = await uniqueNumber(tx, statementNumber(info.name, v.payDate));
      const st = await tx.payStatement.create({
        data: {
          number, payeeType: v.payeeType, ...where,
          periodStart: fromDateInput(v.periodStart), periodEnd: fromDateInput(v.periodEnd), payDate: fromDateInput(v.payDate),
          finalPayment: !!v.finalPayment, notes: v.notes || null, status: "PENDING_APPROVAL", ...totals,
          lines: {
            create: lines.map((l) => ({
              kind: l.kind, description: l.description, amountCents: l.amountCents, sortOrder: l.sortOrder,
              loadId: l.loadId ?? null, settlementId: l.settlementId ?? null, advanceId: l.advanceId ?? null,
              quantity: l.quantity ? Number(l.quantity) : null, rateText: l.rateText ?? null, baseCents: l.baseCents ?? null,
            })),
          },
        },
      });
      if (settlementIds.length) {
        const linked = await tx.settlement.updateMany({ where: { id: { in: settlementIds }, statementId: null, status: "DUE" }, data: { statementId: st.id } });
        if (linked.count !== settlementIds.length) throw new RuleError("Some loads were just added to another statement. Refresh and try again.");
      }
      await audit(tx, { userId: user.id, action: "STATEMENT_CREATED", entityType: "PayStatement", entityId: st.id, summary: `${number} created for ${info.name} — net ${formatMoney(totals.netCents)}` });
      await auditOverride(tx, user, reason, { entityType: "PayStatement", entityId: st.id, label: number }, hit);
      return { id: st.id, number };
    });
    revalidateAll();
    return { ok: true, data: out, message: `${out.number} queued for approval.` };
  } catch (e) {
    return fail(e);
  }
}

export async function approveStatement(id: string): Promise<ActionResult> {
  try {
    const user = await assertPermission("settlements:pay");
    const st = await db.payStatement.findUniqueOrThrow({ where: { id } });
    const res = await db.payStatement.updateMany({ where: { id, status: "PENDING_APPROVAL" }, data: { status: "APPROVED" } });
    if (res.count !== 1) throw new RuleError(`${st.number} is not waiting for approval.`);
    await audit(db, { userId: user.id, action: "STATEMENT_APPROVED", entityType: "PayStatement", entityId: id, summary: `${st.number} approved` });
    revalidateAll();
    return { ok: true, message: `${st.number} approved.` };
  } catch (e) {
    return fail(e);
  }
}

export async function payStatement(id: string, payment: PaymentInput): Promise<ActionResult> {
  try {
    const user = await assertPermission("settlements:pay");
    const { paidAt, ref } = paymentDetails(payment);
    const number = await db.$transaction(async (tx) => {
      const st = await tx.payStatement.findUniqueOrThrow({ where: { id }, include: { settlements: { select: { id: true } } } });
      const res = await tx.payStatement.updateMany({ where: { id, status: "APPROVED" }, data: { status: "PAID", paidAt, paidById: user.id, paymentRef: ref } });
      if (res.count !== 1) throw new RuleError(`${st.number} must be approved before it is paid.`);
      await markSettlementsPaid(tx, user, st.settlements.map((s) => s.id), paidAt, ref);
      await audit(tx, { userId: user.id, action: "STATEMENT_PAID", entityType: "PayStatement", entityId: id, summary: `${st.number} paid ${formatMoney(st.netCents)} (${ref})` });
      return st.number;
    });
    revalidateAll();
    return { ok: true, message: `${number} paid (${ref}).` };
  } catch (e) {
    return fail(e);
  }
}

/** Cancel an unpaid statement; its loads go back to Due and advances are owed again. */
export async function cancelStatement(id: string): Promise<ActionResult> {
  try {
    const user = await assertPermission("settlements:create");
    const number = await db.$transaction(async (tx) => {
      const st = await tx.payStatement.findUniqueOrThrow({ where: { id } });
      if (st.status === "PAID") throw new RuleError("Paid statements are read-only.");
      await tx.settlement.updateMany({ where: { statementId: id }, data: { statementId: null } });
      await tx.payStatement.delete({ where: { id } });
      await audit(tx, { userId: user.id, action: "STATEMENT_CANCELLED", entityType: "PayStatement", entityId: id, summary: `${st.number} cancelled` });
      return st.number;
    });
    revalidateAll();
    return { ok: true, message: `${number} cancelled. Its loads are Due again.` };
  } catch (e) {
    return fail(e);
  }
}

/**
 * Every paid load must be on a statement. Loads that were paid one by one before (outside a statement)
 * are put on a paid statement so the driver's earnings, "Paid" and Reports all show them.
 */
export async function statementForPaidLoads(driverId: string): Promise<ActionResult> {
  try {
    const user = await assertPermission("settlements:create");
    const rows = await db.settlement.findMany({ where: { driverId, status: "PAID", statementId: null }, include: { load: { select: { id: true, loadNumber: true, pickupDate: true, rateCents: true, extrasCents: true } } }, orderBy: { paidAt: "asc" } });
    if (!rows.length) throw new RuleError("No paid loads are missing a statement.");
    const info = await payeeInfo(db, "DRIVER", driverId);
    const last = rows[rows.length - 1];
    const payDay = (last.paidAt ?? new Date()).toISOString().slice(0, 10);
    const lines = rows.map((r, i) => ({
      kind: r.isAdjustment ? (r.grossCents < 0 ? "DEDUCTION" : "EXTRA") : "LOAD", description: r.load ? `${r.load.loadNumber} pay (paid ${fmtDay(r.paidAt)} · ${r.paymentRef ?? ""})` : `Adjustment: ${r.memo ?? ""}`,
      amountCents: r.netCents, loadId: r.load?.id ?? null, settlementId: r.id, sortOrder: i, baseCents: r.load ? r.load.rateCents + r.load.extrasCents : null,
    }));
    const totals = statementTotals(lines);
    const dates = rows.map((r) => (r.load?.pickupDate ?? r.createdAt).toISOString().slice(0, 10)).sort();
    const number = await db.$transaction(async (tx) => {
      const n = await uniqueNumber(tx, statementNumber(info.name, payDay));
      const st = await tx.payStatement.create({
        data: {
          number: n, payeeType: "DRIVER", driverId, periodStart: fromDateInput(dates[0]), periodEnd: fromDateInput(dates[dates.length - 1]), payDate: fromDateInput(payDay),
          status: "PAID", paidAt: last.paidAt, paidById: user.id, paymentRef: last.paymentRef, notes: "Loads that were paid one by one, put on a statement for the record.", ...totals,
          lines: { create: lines },
        },
      });
      await tx.settlement.updateMany({ where: { id: { in: rows.map((r) => r.id) } }, data: { statementId: st.id } });
      await audit(tx, { userId: user.id, action: "STATEMENT_CREATED", entityType: "PayStatement", entityId: st.id, summary: `${n} made for ${rows.length} already-paid load(s) of ${info.name}` });
      return n;
    });
    revalidateAll();
    return { ok: true, message: `${number} made for ${rows.length} paid load${rows.length === 1 ? "" : "s"}.` };
  } catch (e) {
    return fail(e);
  }
}

const quickLoadSchema = z.object({
  driverId: z.string().min(1),
  customerId: z.string().min(1, "Choose the broker"),
  tripNumber: z.string().trim().max(60).optional(),
  pickupDate: dateStr("Pickup date"),
  fromCity: z.string().trim().min(1, "From city"),
  fromState: z.string().trim().length(2, "State"),
  toCity: z.string().trim().min(1, "To city"),
  toState: z.string().trim().length(2, "State"),
  rate: z.string().trim().refine((v) => dollarsToCents(v) > 0, "Enter the load amount"),
  miles: z.coerce.number().int().min(1, "Miles").max(10000),
});
export type QuickLoadInput = z.input<typeof quickLoadSchema>;

/** "Add a load" typed straight onto a settlement. It is also saved to the loads list (delivered, with the driver's pay due). */
export async function quickAddLoad(input: QuickLoadInput): Promise<ActionResult<{ settlementId: string }>> {
  try {
    const user = await assertPermission("settlements:create");
    const parsed = quickLoadSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    const driver = await db.driver.findUniqueOrThrow({ where: { id: v.driverId } });
    const { loadTotalCents, driverGrossCents } = await import("@/lib/pay");
    const rows = await db.load.findMany({ select: { loadNumber: true } });
    const max = rows.reduce((m, r) => Math.max(m, /^LD-\d+$/.test(r.loadNumber) ? parseInt(r.loadNumber.slice(3), 10) : 0), 9000);
    const loadNumber = v.tripNumber && !(await db.load.findUnique({ where: { loadNumber: v.tripNumber } })) ? v.tripNumber : `LD-${max + 1}`;
    const pickup = fromDateTimeInput(`${v.pickupDate}T08:00`);
    const rateCents = dollarsToCents(v.rate);
    const out = await db.$transaction(async (tx) => {
      const load = await tx.load.create({
        data: {
          loadNumber, customerId: v.customerId, brokerLoadNumber: v.tripNumber || null, weightLbs: 1, totalMiles: v.miles, loadedMiles: v.miles, rateCents,
          status: "DELIVERED", driverId: driver.id, truckId: driver.truckId, lockedPayMethod: driver.payMethod, lockedPayRate: driver.payRate,
          pickupDate: pickup, deliveryDate: null, dispatchedAt: pickup, deliveredAt: new Date(), notes: "Added from a pay statement",
          stops: { create: [
            { sequence: 1, type: "PICKUP", city: v.fromCity, state: v.fromState.toUpperCase(), appointmentAt: pickup, hasTime: false, completedAt: pickup },
            { sequence: 2, type: "DELIVERY", city: v.toCity, state: v.toState.toUpperCase(), appointmentAt: null, hasTime: false },
          ] },
        },
      });
      const gross = driverGrossCents({ payMethod: driver.payMethod, payRate: driver.payRate }, { ...load, extrasCents: 0 });
      const s = await tx.settlement.create({ data: { loadId: load.id, driverId: driver.id, miles: v.miles, payMethod: driver.payMethod, payRate: driver.payRate, grossCents: gross, advanceCents: 0, netCents: gross } });
      await audit(tx, { userId: user.id, action: "LOAD_CREATED", entityType: "Load", entityId: load.id, summary: `${loadNumber} added from a pay statement (${formatMoney(loadTotalCents(load))})` });
      return { settlementId: s.id };
    });
    revalidateAll();
    return { ok: true, data: out, message: `${loadNumber} saved to the loads list.` };
  } catch (e) {
    return fail(e);
  }
}
