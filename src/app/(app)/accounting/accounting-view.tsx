"use client";

import { useMemo, useState, useTransition } from "react";
import { Download, FileText, Loader2, Printer } from "lucide-react";
import { toast } from "sonner";
import type { Invoice, InvoicePayment } from "@prisma/client";
import { PageHeader, StatCard, TableCard, Td, Th } from "@/components/common/page-header";
import { Field, FilterSelect, NativeSelect, SearchInput, TextInput } from "@/components/common/form";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import { useForm } from "@/components/common/use-form";
import { downloadCsv } from "@/components/loads/load-utils";
import { invoiceLoad, recordInvoicePayment, setFactoring, suggestInvoiceNumber, type InvoiceInput, type InvoicePaymentInput } from "@/app/actions/accounting";
import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { centsToDollarsInput, formatBps, formatMoney } from "@/lib/money";
import { daysUntil, fmtDate, fmtDay, monthOf, todayInCompanyTz } from "@/lib/dates";
import { cn } from "@/lib/utils";

type InvRow = Invoice & {
  customer: { name: string; mcNumber: string | null; quickPayBps: number | null };
  load: { loadNumber: string; commodity: string | null };
  payments: InvoicePayment[];
};
type Ready = { id: string; loadNumber: string; rateCents: number; extrasCents: number; deliveredAt: Date | null; customer: { name: string; paymentTermsDays: number } };

function invoiceState(i: InvRow) {
  if (i.status === "PAID") return { label: "Paid", tone: "text-emerald-600", key: "PAID" };
  if (daysUntil(i.dueDate) < 0) return { label: `Overdue ${-daysUntil(i.dueDate)}d`, tone: "text-red-600", key: "OVERDUE" };
  if (i.balanceCents < i.amountCents) return { label: "Partially Paid", tone: "text-blue-600", key: "UNPAID" };
  return { label: "Unpaid", tone: "text-orange-600", key: "UNPAID" };
}

export function AccountingView({ invoices, readyToInvoice, canEdit }: { invoices: InvRow[]; readyToInvoice: Ready[]; canEdit: boolean }) {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [paying, setPaying] = useState<InvRow | null>(null);
  const [details, setDetails] = useState<InvRow | null>(null);
  const [pending] = useTransition();

  const open = invoices.filter((i) => i.status === "UNPAID");
  const ar = open.reduce((s, i) => s + i.balanceCents, 0);
  const overdue = open.filter((i) => daysUntil(i.dueDate) < 0);
  const thisMonth = monthOf(new Date());
  const collected = invoices.flatMap((i) => i.payments).filter((p) => p.date.toISOString().slice(0, 7) === thisMonth).reduce((s, p) => s + p.amountCents, 0);
  const readyTotal = readyToInvoice.reduce((s, l) => s + l.rateCents + l.extrasCents, 0);
  const [invoicing, setInvoicing] = useState<Ready | null>(null);
  const sp = useSearchParams();

  // Aging by days past due
  const buckets = [
    { label: "Current", test: (d: number) => d >= 0 },
    { label: "1–30 days", test: (d: number) => d < 0 && d >= -30 },
    { label: "31–60 days", test: (d: number) => d < -30 && d >= -60 },
    { label: "60+ days", test: (d: number) => d < -60 },
  ].map((b) => ({ ...b, cents: open.filter((i) => b.test(daysUntil(i.dueDate))).reduce((s, i) => s + i.balanceCents, 0) }));

  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    return invoices.filter((i) => {
      const st = invoiceState(i).key;
      if (status && !(status === st || (status === "UNPAID" && st === "OVERDUE") || (status === "FACTORED" && i.factored))) return false;
      return !n || [i.number, i.customer.name, i.customer.mcNumber, i.load.loadNumber].filter(Boolean).join(" ").toLowerCase().includes(n);
    });
  }, [invoices, q, status]);

  useEffect(() => {
    const id = sp.get("open");
    const i = id ? invoices.find((x) => x.id === id) : null;
    if (i) setDetails(i);
    // From Loads / Dispatch Board "Create Invoice": open the invoice form for that load.
    const lid = sp.get("invoice");
    const l = lid ? readyToInvoice.find((x) => x.id === lid) : null;
    if (l) setInvoicing(l);
  }, [sp, invoices, readyToInvoice]);

  const exportCsv = () =>
    downloadCsv(
      `invoices-${todayInCompanyTz()}.csv`,
      ["Invoice #", "Customer", "MC #", "Load #", "Issue Date", "Due Date", "Amount", "Balance", "Status", "Factored"],
      rows.map((i) => [i.number, i.customer.name, i.customer.mcNumber ?? "", i.load.loadNumber, fmtDay(i.issueDate), fmtDay(i.dueDate), (i.amountCents / 100).toFixed(2), (i.balanceCents / 100).toFixed(2), invoiceState(i).label, i.factored ? `Yes (${formatBps(i.factorAdvBps ?? 0)})` : "No"]),
    );

  return (
    <>
      <PageHeader
        title="Accounting & Accounts Receivable"
        meta={[`${invoices.length} Invoices`, "Net Terms, Factoring & Collections"]}
        actions={
          <Button variant="outline" className="h-11 gap-2 px-5 text-[15px]" onClick={exportCsv}>
            <Download className="size-4" /> Export CSV
          </Button>
        }
      />

      <div className="mb-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Outstanding Receivables" value={formatMoney(ar)} sub={`${open.length} open invoice${open.length === 1 ? "" : "s"}`} />
        <StatCard label="Past Due" value={formatMoney(overdue.reduce((s, i) => s + i.balanceCents, 0))} valueClass={overdue.length ? "text-red-600" : ""} sub={overdue.length ? `${overdue.length} invoice(s) past terms` : "All invoices current within terms"} />
        <StatCard label="Collected This Month" value={formatMoney(collected)} valueClass="text-emerald-600" sub="Customer payments received" />
        <StatCard label="Delivered, not invoiced" value={formatMoney(readyTotal)} sub={`${readyToInvoice.length} delivered load${readyToInvoice.length === 1 ? "" : "s"} — start an invoice when you are ready`} />
      </div>

      <div className="mb-6 grid gap-5 xl:grid-cols-[1fr_1fr]">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-bold text-slate-900">AR Aging</h2>
          <p className="text-sm text-slate-500">Open balances by days past due</p>
          <ul className="mt-4 space-y-3">
            {buckets.map((b, idx) => (
              <li key={b.label}>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-700">{b.label}</span>
                  <span className="font-mono font-semibold">{formatMoney(b.cents)}</span>
                </div>
                <div className="mt-1 h-1.5 rounded-full bg-slate-100">
                  <div className={cn("fx-grow-x h-full rounded-full", ["bg-emerald-500", "bg-amber-500", "bg-orange-600", "bg-red-600"][idx])} style={{ width: `${ar ? (b.cents / ar) * 100 : 0}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </section>
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-bold text-slate-900">Delivered loads without an invoice</h2>
          <p className="text-sm text-slate-500">Start a broker or customer invoice on purpose (recipient, number and amount needed)</p>
          <div className="mt-3 divide-y divide-slate-100">
            {readyToInvoice.length === 0 && <p className="py-6 text-center text-sm text-slate-400">Every delivered load is billed.</p>}
            {readyToInvoice.map((l) => (
              <div key={l.id} className="flex items-center justify-between gap-3 py-3">
                <div>
                  <p className="text-sm"><span className="font-mono font-bold">{l.loadNumber}</span> <span className="text-slate-500">· {l.customer.name}</span></p>
                  <p className="text-xs text-slate-500">Delivered {fmtDate(l.deliveredAt)} · Net {l.customer.paymentTermsDays}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono font-semibold">{formatMoney(l.rateCents + l.extrasCents)}</span>
                  {canEdit && (
                    <button disabled={pending} onClick={() => setInvoicing(l)} className="rounded-md bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50">
                      Create Invoice
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className="mb-4 grid gap-3 md:grid-cols-[1fr_220px] lg:max-w-[920px]">
        <SearchInput placeholder="Search by invoice # or broker…" value={q} onChange={(e) => setQ(e.target.value)} />
        <FilterSelect value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All Invoice Statuses</option>
          <option value="UNPAID">Unpaid</option>
          <option value="OVERDUE">Overdue</option>
          <option value="PAID">Paid</option>
          <option value="FACTORED">Factored</option>
        </FilterSelect>
      </div>

      <TableCard>
        <table className="w-full min-w-[1150px]">
          <thead>
            <tr>
              <Th>Invoice #</Th><Th>Broker / Customer</Th><Th>Load Details</Th><Th>Issue Date</Th><Th>Due Date</Th>
              <Th className="text-right">Total Amount</Th><Th className="text-right">Balance Due</Th><Th>Status</Th><Th className="text-right">Actions</Th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={9} className="border-t border-slate-100 py-12 text-center text-sm text-slate-400">No invoices match.</td></tr>}
            {rows.map((i) => {
              const st = invoiceState(i);
              return (
                <tr key={i.id} className="hover:bg-slate-50/60">
                  <Td>
                    <button onClick={() => setDetails(i)} className="font-mono font-bold whitespace-nowrap text-slate-900 hover:underline">{i.number}</button>
                  </Td>
                  <Td>
                    <p className="text-slate-900">{i.customer.name}</p>
                    {i.customer.mcNumber && <p className="text-xs text-slate-500">MC #{i.customer.mcNumber}</p>}
                  </Td>
                  <Td>
                    <p className="font-mono text-slate-900">{i.load.loadNumber}</p>
                    <p className="max-w-[200px] truncate font-mono text-xs text-slate-500">{i.load.commodity ?? "—"}</p>
                  </Td>
                  <Td className="font-mono text-slate-600">{fmtDay(i.issueDate)}</Td>
                  <Td className="font-mono text-slate-600">{fmtDay(i.dueDate)}</Td>
                  <Td className="text-right font-mono font-semibold">{formatMoney(i.amountCents)}</Td>
                  <Td className="text-right font-mono font-semibold">{formatMoney(i.balanceCents)}</Td>
                  <Td>
                    <p className={cn("text-sm font-semibold", st.tone)}>{st.label}</p>
                    {i.factored && <p className="text-xs text-blue-600">Factored ({formatBps(i.factorAdvBps ?? 0)} advance · fee {formatMoney(i.factorFeeCents ?? 0)}){i.status === "PAID" ? " — paid by the factor" : ""}</p>}
                    {i.kind === "CUSTOMER" && <p className="text-xs text-slate-500">Customer invoice</p>}
                  </Td>
                  <Td>
                    <div className="flex items-center justify-end gap-2">
                      <button onClick={() => setDetails(i)} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" title="Details & payments" aria-label="Details">
                        <FileText className="size-4" />
                      </button>
                      <a href={`/print/invoice/${i.id}`} target="_blank" className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" title="Print invoice" aria-label="Print invoice">
                        <Printer className="size-5" />
                      </a>
                      {i.status === "UNPAID" && !i.factored && canEdit && (
                        <button onClick={() => setPaying(i)} className="rounded-md bg-emerald-50 px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-emerald-700 hover:bg-emerald-100">
                          Record Pay
                        </button>
                      )}
                    </div>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableCard>

      {paying && <RecordPayment inv={paying} onClose={() => setPaying(null)} />}
      {invoicing && <NewInvoice load={invoicing} onClose={() => setInvoicing(null)} />}
      {details && <InvoiceDetails inv={details} canEdit={canEdit} onClose={() => setDetails(null)} />}
    </>
  );
}

function NewInvoice({ load, onClose }: { load: Ready; onClose: () => void }) {
  const { bind, set, errors, pending, submit } = useForm<InvoiceInput>({
    loadId: load.id, kind: "BROKER", recipient: load.customer.name, number: "", amount: centsToDollarsInput(load.rateCents + load.extrasCents), issueDate: todayInCompanyTz(),
  });
  useEffect(() => { suggestInvoiceNumber().then((n) => set("number", n)).catch(() => undefined); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={`Invoice ${load.loadNumber}`} description="Check the recipient, number and amount" size="md"
      footer={<><Button variant="outline" className="h-10 px-5" onClick={onClose}>Cancel</Button><Button className="h-10 px-5" disabled={pending} onClick={() => submit(invoiceLoad, onClose)}>{pending && <Loader2 className="animate-spin" />} Create invoice</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Invoice type"><NativeSelect {...bind("kind")}><option value="BROKER">Broker invoice</option><option value="CUSTOMER">Customer invoice</option></NativeSelect></Field>
        <Field label="Invoice number" required error={errors.number}><TextInput className="font-mono" {...bind("number")} /></Field>
        <Field label="Bill to" required error={errors.recipient} className="sm:col-span-2"><TextInput {...bind("recipient")} /></Field>
        <Field label="Amount ($)" required error={errors.amount} hint="Rate + extra pay"><TextInput inputMode="decimal" className="font-mono" {...bind("amount")} /></Field>
        <Field label="Invoice date" error={errors.issueDate}><TextInput type="date" {...bind("issueDate")} /></Field>
      </div>
    </Modal>
  );
}

function RecordPayment({ inv, onClose }: { inv: InvRow; onClose: () => void }) {
  const { bind, errors, pending, submit } = useForm<InvoicePaymentInput>({
    invoiceId: inv.id, amount: centsToDollarsInput(inv.balanceCents), date: todayInCompanyTz(), method: inv.factored ? "Factoring Advance" : "ACH", reference: "",
  });
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Record Payment — ${inv.number}`}
      description={`${inv.customer.name} · ${inv.load.loadNumber} · balance ${formatMoney(inv.balanceCents)}`}
      size="md"
      footer={
        <>
          <Button variant="outline" className="h-10 px-5" onClick={onClose}>Cancel</Button>
          <Button className="h-10 bg-emerald-600 px-5 hover:bg-emerald-700" disabled={pending} onClick={() => submit(recordInvoicePayment, onClose)}>
            {pending && <Loader2 className="animate-spin" />} Record Payment
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Amount Received ($)" required error={errors.amount} hint="Less than the balance = partial payment.">
          <TextInput inputMode="decimal" className="font-mono" {...bind("amount")} />
        </Field>
        <Field label="Date Received" required error={errors.date}><TextInput type="date" max={todayInCompanyTz()} {...bind("date")} /></Field>
        <Field label="Method">
          <NativeSelect {...bind("method")}>
            {["ACH", "Check", "Wire", "Factoring Advance", "QuickPay"].map((m) => <option key={m}>{m}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Reference" error={errors.reference}><TextInput className="font-mono" {...bind("reference")} placeholder="Check # / trace #" /></Field>
      </div>
    </Modal>
  );
}

function InvoiceDetails({ inv, canEdit, onClose }: { inv: InvRow; canEdit: boolean; onClose: () => void }) {
  const [factored, setFactored] = useState(inv.factored);
  const [pct, setPct] = useState(inv.factorAdvBps ? String(inv.factorAdvBps / 100) : "95");
  const [pending, start] = useTransition();
  const saveFactoring = () =>
    start(async () => {
      const r = await setFactoring({ invoiceId: inv.id, factored, advancePct: pct });
      if (r.ok) {
        toast.success(r.message);
        onClose();
      } else toast.error(r.error);
    });
  const paid = inv.amountCents - inv.balanceCents;
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={`Invoice ${inv.number}`} description={`${inv.customer.name} · ${inv.load.loadNumber}`} size="md">
      <div className="space-y-5 text-sm">
        <div className="grid grid-cols-3 gap-3 rounded-lg bg-slate-50 p-4">
          <div><p className="text-slate-500">Amount</p><p className="font-mono font-bold">{formatMoney(inv.amountCents)}</p></div>
          <div><p className="text-slate-500">Received</p><p className="font-mono font-bold text-emerald-600">{formatMoney(paid)}</p></div>
          <div><p className="text-slate-500">Balance</p><p className="font-mono font-bold">{formatMoney(inv.balanceCents)}</p></div>
        </div>
        <p className="text-slate-600">Issued {fmtDay(inv.issueDate)} · Due {fmtDay(inv.dueDate)}{inv.customer.quickPayBps != null ? ` · QuickPay available at ${formatBps(inv.customer.quickPayBps)}` : ""}</p>
        <div>
          <p className="mb-2 text-xs font-bold tracking-wider text-slate-600 uppercase">Payments</p>
          {inv.payments.length === 0 ? (
            <p className="text-slate-400">No payments yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {inv.payments.map((p) => (
                <li key={p.id} className="flex justify-between px-3 py-2">
                  <span>{fmtDay(p.date)} · {p.method}{p.reference ? ` · ${p.reference}` : ""}</span>
                  <span className="font-mono font-semibold">{formatMoney(p.amountCents)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        {canEdit && (inv.status === "UNPAID" || (inv.factored && !inv.factoredAt)) && (
          <div className="rounded-lg border border-slate-200 p-4">
            <p className="mb-3 text-xs font-bold tracking-wider text-slate-600 uppercase">Factoring</p>
            <p className="mb-3 text-xs text-slate-500">The fee = the amount × (100% − advance %). Example: 95% advance on {formatMoney(inv.amountCents)} → fee {formatMoney(Math.round(inv.amountCents * (100 - (Number(pct) || 0)) / 100))}. Saving records the fee once and shows the invoice as paid by the factor.</p>
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex items-center gap-2">
                <input type="checkbox" className="size-4 accent-blue-600" checked={factored} onChange={(e) => setFactored(e.target.checked)} />
                Sold to factoring company
              </label>
              <Field label="Advance %" className="w-28"><TextInput inputMode="decimal" className="font-mono" value={pct} disabled={!factored} onChange={(e) => setPct(e.target.value)} /></Field>
              <Button className="h-10 px-4" disabled={pending} onClick={saveFactoring}>{pending && <Loader2 className="animate-spin" />} Save</Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
