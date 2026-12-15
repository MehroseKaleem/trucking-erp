"use server";

import { randomInt } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission, type CurrentUser } from "@/lib/auth";
import { dollarsToCents, formatMoney } from "@/lib/money";
import { fromDateInput, fromDateTimeInput, todayInCompanyTz } from "@/lib/dates";
import { type ActionResult, RuleError, dateStr, fail, invalid, revalidateAll } from "@/lib/action-utils";

type Tx = Prisma.TransactionClient;

// ───────────────────────────── Payment details ─────────────────────────────

const PAY_METHODS = { DIRECT_DEPOSIT: "DIR-DEP", ACH: "ACH", CHECK: "CHK", CASH: "CASH" } as const;

const paymentSchema = z.object({
  paidOn: dateStr("Payment date"),
  method: z.enum(["DIRECT_DEPOSIT", "ACH", "CHECK", "CASH"]),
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
  const rows = await tx.settlement.findMany({ where: { id: { in: ids } }, include: { load: { select: { loadNumber: true } }, driver: { select: { name: true } } } });
  // Guarded update: only rows still Due get paid; a paid settlement is never modified again.
  const res = await tx.settlement.updateMany({ where: { id: { in: ids }, status: "DUE" }, data: { status: "PAID", paidAt, paidById: user.id, paymentRef: ref } });
  if (res.count !== ids.length) throw new RuleError("Some of these settlements were already paid. Refresh and try again.");
  for (const s of rows) {
    await audit(tx, {
      userId: user.id, action: "SETTLEMENT_PAID", entityType: "Settlement", entityId: s.id,
      summary: `Paid ${s.driver.name} ${formatMoney(s.netCents)} for ${s.load?.loadNumber ?? "adjustment"} (${ref})`,
      details: { netCents: s.netCents, paymentRef: ref },
    });
  }
  return rows;
}

// ───────────────────────────── Per-load settlements ─────────────────────────────

/** Pay one settlement, or several (Pay all due). Settlements on an open statement are paid through the statement. */
export async function paySettlements(ids: string[] | "ALL_DUE", payment: PaymentInput): Promise<ActionResult> {
  try {
    const user = await assertPermission("settlements:pay");
    const { paidAt, ref } = paymentDetails(payment);
    const count = await db.$transaction(async (tx) => {
      const where: Prisma.SettlementWhereInput = ids === "ALL_DUE" ? { status: "DUE", statementId: null } : { id: { in: ids } };
      const rows = await tx.settlement.findMany({ where, select: { id: true, status: true, statementId: true } });
      if (rows.length === 0) throw new RuleError("Nothing is due.");
      if (rows.some((r) => r.status !== "DUE")) throw new RuleError("Paid settlements are read-only. Use an adjustment to correct them.");
      if (rows.some((r) => r.statementId)) throw new RuleError("This settlement is on a payroll statement. Pay it from the statement.");
      await markSettlementsPaid(tx, user, rows.map((r) => r.id), paidAt, ref);
      return rows.length;
    });
    revalidateAll();
    return { ok: true, message: `${count} settlement${count === 1 ? "" : "s"} paid (${ref}).` };
  } catch (e) {
    return fail(e);
  }
}

const adjustmentSchema = z.object({
  settlementId: z.string().min(1),
  amount: z.string().trim().refine((v) => {
    const c = dollarsToCents(v);
    return Number.isFinite(c) && c !== 0 && Math.abs(c) <= 10_000_000;
  }, "Enter a non-zero amount up to ±$100,000 (negative to deduct)"),
  memo: z.string().trim().min(3, "Explain the correction").max(300),
});
export type AdjustmentInput = z.input<typeof adjustmentSchema>;

/** Correct a paid settlement with a new Due adjustment entry — the paid record is never edited. */
export async function createAdjustment(input: AdjustmentInput): Promise<ActionResult> {
  try {
    const user = await assertPermission("settlements:create");
    const parsed = adjustmentSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    const cents = dollarsToCents(v.amount);
    await db.$transaction(async (tx) => {
      const orig = await tx.settlement.findUnique({ where: { id: v.settlementId }, include: { load: { select: { loadNumber: true } }, driver: { select: { name: true } } } });
      if (!orig) throw new RuleError("Settlement not found.");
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
    });
    revalidateAll();
    return { ok: true, message: `Adjustment of ${formatMoney(cents)} added as Due.` };
  } catch (e) {
    return fail(e);
  }
}

// ───────────────────────────── Payroll statements ─────────────────────────────

const optMoney = z.string().trim().optional().refine((v) => !v || (dollarsToCents(v) >= 0 && dollarsToCents(v) <= 10_000_000), "Enter $0 to $100,000");
const statementSchema = z
  .object({
    driverId: z.string().min(1, "Select a driver"),
    periodStart: dateStr("Period start"),
    periodEnd: dateStr("Period end"),
    settlementIds: z.array(z.string()).min(1, "Select at least one delivered load"),
    bonus: optMoney,
    reimbursement: optMoney,
    fuelCard: optMoney,
    cashAdvance: optMoney,
    other: optMoney,
  })
  .refine((v) => v.periodEnd >= v.periodStart, { path: ["periodEnd"], message: "End must be on or after start" });
export type StatementInput = z.input<typeof statementSchema>;

const c = (v?: string) => (v ? dollarsToCents(v) : 0);

async function nextStatementNumber(tx: Tx, year: string) {
  const last = await tx.payStatement.findFirst({ where: { number: { startsWith: `SET-${year}-` } }, orderBy: { number: "desc" }, select: { number: true } });
  const n = last ? parseInt(last.number.split("-")[2], 10) + 1 : 1;
  return `SET-${year}-${String(n).padStart(3, "0")}`;
}

export async function createStatement(input: StatementInput): Promise<ActionResult> {
  try {
    const user = await assertPermission("settlements:create");
    const parsed = statementSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    const number = await db.$transaction(async (tx) => {
      const rows = await tx.settlement.findMany({ where: { id: { in: v.settlementIds } } });
      if (rows.length !== v.settlementIds.length || rows.some((r) => r.driverId !== v.driverId || r.status !== "DUE" || r.statementId)) {
        throw new RuleError("Some selected loads are already paid or on another statement. Refresh and try again.");
      }
      const gross = rows.reduce((s, r) => s + r.grossCents, 0);
      const loadAdvances = rows.reduce((s, r) => s + r.advanceCents, 0);
      const net = gross - loadAdvances + c(v.bonus) + c(v.reimbursement) - c(v.fuelCard) - c(v.cashAdvance) - c(v.other);
      if (net < 0) throw new RuleError(`Deductions exceed earnings by ${formatMoney(-net)}.`);

      const number = await nextStatementNumber(tx, v.periodEnd.slice(0, 4));
      const st = await tx.payStatement.create({
        data: {
          number, driverId: v.driverId, periodStart: fromDateInput(v.periodStart), periodEnd: fromDateInput(v.periodEnd),
          grossCents: gross, loadAdvanceCents: loadAdvances, bonusCents: c(v.bonus), reimbursementCents: c(v.reimbursement),
          fuelCardCents: c(v.fuelCard), cashAdvanceCents: c(v.cashAdvance), otherDeductCents: c(v.other), netCents: net,
          status: "PENDING_APPROVAL",
        },
      });
      const linked = await tx.settlement.updateMany({ where: { id: { in: v.settlementIds }, statementId: null, status: "DUE" }, data: { statementId: st.id } });
      if (linked.count !== v.settlementIds.length) throw new RuleError("Some loads were just added to another statement. Refresh and try again.");
      await audit(tx, { userId: user.id, action: "STATEMENT_CREATED", entityType: "PayStatement", entityId: st.id, summary: `${number} created — net ${formatMoney(net)}` });
      return number;
    });
    revalidateAll();
    return { ok: true, message: `${number} queued for approval.` };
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

/** Cancel an unpaid statement; its loads go back to Due. */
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
