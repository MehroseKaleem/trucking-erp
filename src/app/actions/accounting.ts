"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission } from "@/lib/auth";
import { dollarsToCents, formatMoney } from "@/lib/money";
import { fromDateInput, todayInCompanyTz } from "@/lib/dates";
import { transitionLoad } from "@/lib/load-workflow";
import { type ActionResult, RuleError, dateStr, fail, invalid, revalidateAll } from "@/lib/action-utils";
import { fmtDay } from "@/lib/dates";
import { auditOverride, duplicateReason, guardDuplicate, type DuplicateHit } from "@/lib/duplicates";

const paymentSchema = z.object({
  invoiceId: z.string().min(1),
  amount: z.string().trim().refine((v) => dollarsToCents(v) > 0 && dollarsToCents(v) <= 50_000_000, "Enter a positive amount up to $500,000"),
  date: dateStr("Payment date"),
  method: z.enum(["ACH", "Check", "Wire", "Factoring Advance", "QuickPay"]),
  reference: z.string().trim().max(60).optional(),
  duplicateReason,
});
export type InvoicePaymentInput = z.input<typeof paymentSchema>;

/** Record a full or partial customer payment. A fully paid invoice marks its load Paid. */
export async function recordInvoicePayment(input: InvoicePaymentInput): Promise<ActionResult> {
  try {
    const user = await assertPermission("ar:edit");
    const parsed = paymentSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    if (v.date > todayInCompanyTz()) return { ok: false, error: "Payment date can't be in the future.", fieldErrors: { date: "Can't be in the future" } };
    const cents = dollarsToCents(v.amount);
    // Same payment already saved? Same invoice + amount + check / reference number.
    const same = await db.invoicePayment.findFirst({ where: { invoiceId: v.invoiceId, amountCents: cents, reference: v.reference || null }, select: { id: true, date: true, reference: true } });
    const hit: DuplicateHit | null = same ? { message: `A ${formatMoney(cents)} payment${same.reference ? ` with reference ${same.reference}` : ""} on ${fmtDay(same.date)} is already saved on this invoice.`, href: `/accounting?open=${v.invoiceId}`, entityType: "Invoice", entityId: v.invoiceId } : null;
    const reason = guardDuplicate(hit, v.duplicateReason);

    const message = await db.$transaction(async (tx) => {
      const inv = await tx.invoice.findUniqueOrThrow({ where: { id: v.invoiceId }, include: { load: { select: { id: true, status: true } } } });
      if (inv.status !== "UNPAID") throw new RuleError(`${inv.number} is already paid.`);
      if (cents > inv.balanceCents) throw new RuleError(`Payment is more than the ${formatMoney(inv.balanceCents)} balance.`);

      await tx.invoicePayment.create({
        data: { invoiceId: inv.id, date: fromDateInput(v.date), amountCents: cents, method: v.method, reference: v.reference || null, recordedById: user.id },
      });
      const balance = inv.balanceCents - cents;
      // Guard against two people recording the same payment at once.
      const res = await tx.invoice.updateMany({ where: { id: inv.id, balanceCents: inv.balanceCents }, data: { balanceCents: balance } });
      if (res.count !== 1) throw new RuleError("This invoice was just updated. Refresh and try again.");
      await audit(tx, {
        userId: user.id, action: "INVOICE_PAYMENT", entityType: "Invoice", entityId: inv.id,
        summary: `${formatMoney(cents)} received on ${inv.number} (${v.method}${v.reference ? ` ${v.reference}` : ""})`,
      });
      await auditOverride(tx, user, reason, { entityType: "Invoice", entityId: inv.id, label: inv.number }, hit);

      if (balance === 0) {
        if (inv.load.status === "INVOICED") await transitionLoad(tx, user, inv.load.id, "PAID");
        else await tx.invoice.update({ where: { id: inv.id }, data: { status: "PAID", paidAt: new Date() } });
        return `${inv.number} paid in full.`;
      }
      return `${formatMoney(cents)} recorded. ${formatMoney(balance)} still due on ${inv.number}.`;
    });
    revalidateAll();
    return { ok: true, message };
  } catch (e) {
    return fail(e);
  }
}

const invoiceSchema = z.object({
  loadId: z.string().min(1),
  kind: z.enum(["BROKER", "CUSTOMER"]),
  recipient: z.string().trim().min(1, "Who is the invoice to?").max(200),
  number: z.string().trim().min(1, "Invoice number is needed").max(40),
  amount: z.string().trim().refine((v) => dollarsToCents(v) > 0, "Enter the amount"),
  issueDate: dateStr("Invoice date"),
  duplicateReason,
});
export type InvoiceInput = z.input<typeof invoiceSchema>;

/** Start a broker or customer invoice on purpose from a saved load (recipient, number and amount needed). */
export async function invoiceLoad(input: InvoiceInput): Promise<ActionResult> {
  try {
    const user = await assertPermission("ar:edit");
    const parsed = invoiceSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    // The same load invoiced twice, or the same invoice number used twice.
    const [sameLoad, sameNumber] = await Promise.all([
      db.invoice.findUnique({ where: { loadId: v.loadId }, select: { id: true, number: true } }),
      db.invoice.findUnique({ where: { number: v.number }, select: { id: true, number: true } }),
    ]);
    if (sameLoad) throw new RuleError(`This load is already invoiced on ${sameLoad.number}.`);
    if (sameNumber) return { ok: false, error: `Invoice number ${v.number} is already used.`, fieldErrors: { number: "Already used" }, duplicate: { message: `Invoice number ${v.number} is already used.`, href: `/accounting?open=${sameNumber.id}`, entityType: "Invoice", entityId: sameNumber.id } };
    const r = await db.$transaction((tx) => transitionLoad(tx, user, v.loadId, "INVOICED", { number: v.number, amountCents: dollarsToCents(v.amount), recipient: v.recipient, kind: v.kind, issueDate: fromDateInput(v.issueDate) }));
    revalidateAll();
    return { ok: true, message: `${r.loadNumber} invoiced as ${v.number}.` };
  } catch (e) {
    return fail(e);
  }
}

/** Next free invoice number (suggested in the form). */
export async function suggestInvoiceNumber(): Promise<string> {
  await assertPermission("ar:view");
  const { nextInvoiceNumber } = await import("@/lib/load-workflow");
  return db.$transaction((tx) => nextInvoiceNumber(tx));
}

const factoringSchema = z.object({
  invoiceId: z.string().min(1),
  factored: z.boolean(),
  advancePct: z.string().trim().optional(),
  date: z.string().optional(),
});

/**
 * Sell an invoice to the factoring company. The fee comes from the factoring % on the invoice
 * (95% advance → 5% fee), it is recorded once as a Factoring fees expense, and the invoice shows as paid by the factor.
 */
export async function setFactoring(input: z.input<typeof factoringSchema>): Promise<ActionResult> {
  try {
    const user = await assertPermission("ar:edit");
    const v = factoringSchema.parse(input);
    const pct = Number(v.advancePct || "0");
    if (v.factored && !(pct > 0 && pct <= 100)) return { ok: false, error: "Advance must be between 0 and 100%." };
    const date = v.date && /^\d{4}-\d{2}-\d{2}$/.test(v.date) ? v.date : todayInCompanyTz();
    const msg = await db.$transaction(async (tx) => {
      const inv = await tx.invoice.findUniqueOrThrow({ where: { id: v.invoiceId }, include: { load: { select: { id: true, status: true, truckId: true, trailerId: true, loadNumber: true } }, customer: { select: { name: true } } } });
      if (!v.factored) {
        if (inv.factoredAt) throw new RuleError(`${inv.number} was already paid by the factor and can't be un-factored. Record a correction instead.`);
        await tx.invoice.update({ where: { id: inv.id }, data: { factored: false, factorAdvBps: null, factorFeeCents: null } });
        await audit(tx, { userId: user.id, action: "INVOICE_UPDATED", entityType: "Invoice", entityId: inv.id, summary: `${inv.number} removed from factoring` });
        return `${inv.number} no longer factored.`;
      }
      const bps = Math.round(pct * 100);
      const fee = Math.round((inv.amountCents * (10000 - bps)) / 10000);
      await tx.invoice.update({ where: { id: inv.id }, data: { factored: true, factorAdvBps: bps, factorFeeCents: fee, factoredAt: inv.factoredAt ?? new Date() } });
      // One factoring-fee expense per invoice, always matching the invoice's %.
      const existing = await tx.expense.findFirst({ where: { source: "FACTORING", sourceId: inv.id } });
      const exp = { date: fromDateInput(date), category: "FACTORING_FEES", payee: "Factoring company", description: `Factoring fee ${(100 - pct).toFixed(2).replace(/\.00$/, "")}% on ${inv.number} (${inv.load.loadNumber})`, truckId: inv.load.truckId, trailerId: inv.load.trailerId, loadId: inv.load.id, method: "DEDUCTED", amountCents: fee, source: "FACTORING", sourceId: inv.id };
      if (existing) await tx.expense.update({ where: { id: existing.id }, data: exp });
      else if (fee > 0) await tx.expense.create({ data: exp });
      // The factor pays the invoice: advance received + fee kept by the factor = the full amount.
      if (inv.status === "UNPAID" && inv.balanceCents > 0) {
        await tx.invoicePayment.create({ data: { invoiceId: inv.id, date: fromDateInput(date), amountCents: inv.balanceCents, method: "Factoring Advance", reference: `Paid by factor (${pct}% advance, ${formatMoney(fee)} fee)`, recordedById: user.id } });
        await tx.invoice.update({ where: { id: inv.id }, data: { balanceCents: 0 } });
        if (inv.load.status === "INVOICED") await transitionLoad(tx, user, inv.load.id, "PAID");
        else await tx.invoice.update({ where: { id: inv.id }, data: { status: "PAID", paidAt: new Date() } });
      }
      await audit(tx, { userId: user.id, action: "INVOICE_FACTORED", entityType: "Invoice", entityId: inv.id, summary: `${inv.number} factored at ${pct}% advance — fee ${formatMoney(fee)}, paid by the factor` });
      return `${inv.number} factored: fee ${formatMoney(fee)}, shown as paid by the factor.`;
    });
    revalidateAll();
    return { ok: true, message: msg };
  } catch (e) {
    return fail(e);
  }
}
