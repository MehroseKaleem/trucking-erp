"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission } from "@/lib/auth";
import { dollarsToCents, formatMoney } from "@/lib/money";
import { fromDateInput, todayInCompanyTz } from "@/lib/dates";
import { transitionLoad } from "@/lib/load-workflow";
import { type ActionResult, RuleError, dateStr, fail, invalid, revalidateAll } from "@/lib/action-utils";

const paymentSchema = z.object({
  invoiceId: z.string().min(1),
  amount: z.string().trim().refine((v) => dollarsToCents(v) > 0 && dollarsToCents(v) <= 50_000_000, "Enter a positive amount up to $500,000"),
  date: dateStr("Payment date"),
  method: z.enum(["ACH", "Check", "Wire", "Factoring Advance", "QuickPay"]),
  reference: z.string().trim().max(60).optional(),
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

/** Create the invoice for a delivered load. */
export async function invoiceLoad(loadId: string): Promise<ActionResult> {
  try {
    const user = await assertPermission("ar:edit");
    const r = await db.$transaction((tx) => transitionLoad(tx, user, loadId, "INVOICED"));
    revalidateAll();
    return { ok: true, message: `${r.loadNumber} invoiced.` };
  } catch (e) {
    return fail(e);
  }
}

const factoringSchema = z.object({
  invoiceId: z.string().min(1),
  factored: z.boolean(),
  advancePct: z.string().trim().optional(),
});

export async function setFactoring(input: z.input<typeof factoringSchema>): Promise<ActionResult> {
  try {
    const user = await assertPermission("ar:edit");
    const v = factoringSchema.parse(input);
    const pct = Number(v.advancePct || "0");
    if (v.factored && !(pct > 0 && pct <= 100)) return { ok: false, error: "Advance must be between 0 and 100%." };
    const inv = await db.invoice.update({
      where: { id: v.invoiceId },
      data: { factored: v.factored, factorAdvBps: v.factored ? Math.round(pct * 100) : null },
    });
    await audit(db, {
      userId: user.id, action: "INVOICE_UPDATED", entityType: "Invoice", entityId: inv.id,
      summary: v.factored ? `${inv.number} sent to factoring (${pct}% advance)` : `${inv.number} removed from factoring`,
    });
    revalidateAll();
    return { ok: true, message: v.factored ? `${inv.number} marked factored.` : `${inv.number} no longer factored.` };
  } catch (e) {
    return fail(e);
  }
}
