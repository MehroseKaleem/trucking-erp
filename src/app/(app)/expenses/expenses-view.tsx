"use client";

import { useMemo, useState, useTransition } from "react";
import { Download, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { Expense, ExpenseCategory } from "@prisma/client";
import { PageHeader, StatCard, TableCard, Td, Th } from "@/components/common/page-header";
import { Field, FilterSelect, NativeSelect, SearchInput, TextInput } from "@/components/common/form";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import { useForm } from "@/components/common/use-form";
import { downloadCsv } from "@/components/loads/load-utils";
import { deleteExpense, saveExpense, type ExpenseInput } from "@/app/actions/costs";
import { centsToDollarsInput, formatMoney } from "@/lib/money";
import { fmtDay, toDateInput, todayInCompanyTz } from "@/lib/dates";

type Row = Expense & { truck: { unitNumber: string } | null };

export const CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  FUEL: "Fuel",
  FACTORING_FEES: "Factoring Fees",
  REPAIRS_MAINTENANCE: "Repairs Maintenance",
  TRUCK_PAYMENT: "Truck Payment",
  INSURANCE: "Insurance",
  TOLLS: "Tolls",
  PERMITS_LICENSES: "Permits & Licenses",
  OFFICE: "Office & Admin",
  OTHER: "Other",
};
const METHODS = ["ACH", "CARD", "FUEL CARD", "CHECK", "CASH", "WIRE"];

const PERIODS = [
  { v: "MTD", label: "This Month" },
  { v: "90", label: "Last 90 Days" },
  { v: "YTD", label: "Year to Date" },
  { v: "ALL", label: "All Time" },
];

function periodStart(p: string): string | null {
  const today = todayInCompanyTz();
  if (p === "MTD") return today.slice(0, 8) + "01";
  if (p === "YTD") return today.slice(0, 5) + "01-01";
  if (p === "90") return new Date(new Date(`${today}T00:00:00Z`).getTime() - 90 * 86400000).toISOString().slice(0, 10);
  return null;
}

export function ExpensesView({ expenses, trucks, canEdit }: { expenses: Row[]; trucks: { id: string; unitNumber: string }[]; canEdit: boolean }) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [unit, setUnit] = useState("");
  const [period, setPeriod] = useState("ALL");
  const [form, setForm] = useState<{ key: number; id: string | null; values: ExpenseInput } | null>(null);
  const [pending, start] = useTransition();

  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    const from = periodStart(period);
    return expenses.filter(
      (e) =>
        (!from || e.date.toISOString().slice(0, 10) >= from) &&
        (!cat || e.category === cat) &&
        (!unit || (unit === "GENERAL" ? !e.truckId : e.truckId === unit)) &&
        (!n || [e.payee, e.description, e.method, e.truck?.unitNumber, CATEGORY_LABEL[e.category]].filter(Boolean).join(" ").toLowerCase().includes(n)),
    );
  }, [expenses, q, cat, unit, period]);

  const total = rows.reduce((s, e) => s + e.amountCents, 0);
  const byCat = (Object.keys(CATEGORY_LABEL) as ExpenseCategory[])
    .map((k) => ({ k, cents: rows.filter((e) => e.category === k).reduce((s, e) => s + e.amountCents, 0) }))
    .filter((x) => x.cents > 0)
    .sort((a, b) => b.cents - a.cents);
  const sum = (ks: ExpenseCategory[]) => rows.filter((e) => ks.includes(e.category)).reduce((s, e) => s + e.amountCents, 0);

  const open = (e?: Row) =>
    setForm({
      key: Date.now(),
      id: e?.id ?? null,
      values: e
        ? { date: toDateInput(e.date), category: e.category, payee: e.payee, description: e.description, truckId: e.truckId ?? "", method: e.method, amount: centsToDollarsInput(e.amountCents) }
        : { date: todayInCompanyTz(), category: "REPAIRS_MAINTENANCE", payee: "", description: "", truckId: "", method: "ACH", amount: "" },
    });

  const remove = (e: Row) => {
    if (!window.confirm(`Delete ${formatMoney(e.amountCents)} to ${e.payee}?`)) return;
    start(async () => {
      const r = await deleteExpense(e.id);
      if (r.ok) toast.success(r.message);
      else toast.error(r.error);
    });
  };

  const exportCsv = () =>
    downloadCsv(
      `expenses-${todayInCompanyTz()}.csv`,
      ["Date", "Category", "Payee", "Description", "Asset", "Method", "Amount"],
      rows.map((e) => [fmtDay(e.date), CATEGORY_LABEL[e.category], e.payee, e.description, e.truck ? `Unit ${e.truck.unitNumber}` : "Company General", e.method, (e.amountCents / 100).toFixed(2)]),
    );

  return (
    <>
      <PageHeader
        title="Operating Expenses & Overhead"
        meta={[`${expenses.length} Ledger Entries`, "Cost Per Mile & Asset Allocation"]}
        actions={
          <>
            <Button variant="outline" className="h-11 gap-2 px-5 text-[15px]" onClick={exportCsv}>
              <Download className="size-4" /> Export CSV
            </Button>
            {canEdit && (
              <Button className="h-11 gap-2 px-5 text-[15px]" onClick={() => open()}>
                <Plus className="size-4" /> + Record Expense
              </Button>
            )}
          </>
        }
      />

      <div className="mb-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total Expenses" value={formatMoney(total)} sub={`${rows.length} entries · ${PERIODS.find((p) => p.v === period)?.label}`} />
        <StatCard label="Fuel & Tolls" value={formatMoney(sum(["FUEL", "TOLLS"]))} sub="Variable trip costs" />
        <StatCard label="Repairs & Maintenance" value={formatMoney(sum(["REPAIRS_MAINTENANCE"]))} sub="Parts, PM and shop labor" />
        <StatCard label="Fixed Costs" value={formatMoney(sum(["TRUCK_PAYMENT", "INSURANCE", "PERMITS_LICENSES"]))} sub="Truck notes, insurance, permits" />
      </div>

      {byCat.length > 0 && (
        <section className="mb-6 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-3 font-bold text-slate-900">Spend by Category</h2>
          <ul className="grid gap-x-8 gap-y-3 md:grid-cols-2">
            {byCat.map((c) => (
              <li key={c.k}>
                <div className="flex justify-between text-sm">
                  <button onClick={() => setCat(c.k)} className="text-slate-700 hover:underline">{CATEGORY_LABEL[c.k]}</button>
                  <span className="font-mono font-semibold">{formatMoney(c.cents)} <span className="text-xs font-normal text-slate-400">{((c.cents / total) * 100).toFixed(0)}%</span></span>
                </div>
                <div className="mt-1 h-1.5 rounded-full bg-slate-100">
                  <div className="fx-grow-x h-full rounded-full bg-lime" style={{ width: `${(c.cents / byCat[0].cents) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mb-4 grid gap-3 md:grid-cols-[1fr_170px_190px_160px]">
        <SearchInput placeholder="Search payee, description, method…" value={q} onChange={(e) => setQ(e.target.value)} />
        <FilterSelect value={period} onChange={(e) => setPeriod(e.target.value)}>
          {PERIODS.map((p) => <option key={p.v} value={p.v}>{p.label}</option>)}
        </FilterSelect>
        <FilterSelect value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">All Categories</option>
          {(Object.keys(CATEGORY_LABEL) as ExpenseCategory[]).map((k) => <option key={k} value={k}>{CATEGORY_LABEL[k]}</option>)}
        </FilterSelect>
        <FilterSelect value={unit} onChange={(e) => setUnit(e.target.value)}>
          <option value="">All Assets</option>
          <option value="GENERAL">Company General</option>
          {trucks.map((t) => <option key={t.id} value={t.id}>Unit {t.unitNumber}</option>)}
        </FilterSelect>
      </div>

      <TableCard>
        <table className="w-full min-w-[1050px]">
          <thead>
            <tr>
              <Th>Date</Th><Th>Category</Th><Th>Payee</Th><Th>Description</Th><Th>Asset</Th><Th>Method</Th><Th className="text-right">Amount</Th>
              {canEdit && <Th className="text-right">Actions</Th>}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={8} className="border-t border-slate-100 py-12 text-center text-sm text-slate-400">No expenses match.</td></tr>}
            {rows.map((e) => (
              <tr key={e.id} className="hover:bg-slate-50/60">
                <Td className="font-mono whitespace-nowrap text-slate-600">{fmtDay(e.date)}</Td>
                <Td className="text-slate-900">{CATEGORY_LABEL[e.category]}</Td>
                <Td className="max-w-[180px] font-medium text-slate-900">{e.payee}</Td>
                <Td className="max-w-[340px] truncate text-slate-600" >{e.description}</Td>
                <Td className="font-mono text-sm">{e.truck ? `Unit ${e.truck.unitNumber}` : <span className="text-slate-400">Company General</span>}</Td>
                <Td className="font-mono text-sm text-slate-500">{e.method}</Td>
                <Td className="text-right font-mono font-bold text-slate-900">{formatMoney(e.amountCents)}</Td>
                {canEdit && (
                  <Td className="text-right whitespace-nowrap">
                    <button onClick={() => open(e)} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Edit expense"><Pencil className="size-4" /></button>
                    <button disabled={pending} onClick={() => remove(e)} className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="Delete expense"><Trash2 className="size-4" /></button>
                  </Td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>

      {form && <ExpenseForm key={form.key} id={form.id} initial={form.values} trucks={trucks} onClose={() => setForm(null)} />}
    </>
  );
}

function ExpenseForm({ id, initial, trucks, onClose }: { id: string | null; initial: ExpenseInput; trucks: { id: string; unitNumber: string }[]; onClose: () => void }) {
  const { bind, errors, pending, submit } = useForm(initial);
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={id ? "Edit Expense" : "Record Operating Expense"}
      size="md"
      footer={
        <>
          <Button variant="outline" className="h-10 px-5" onClick={onClose}>Cancel</Button>
          <Button className="h-10 px-5" disabled={pending} onClick={() => submit((x) => saveExpense(id, x), onClose)}>
            {pending && <Loader2 className="animate-spin" />} Save Expense
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Date" required error={errors.date}><TextInput type="date" max={todayInCompanyTz()} {...bind("date")} /></Field>
        <Field label="Category" required>
          <NativeSelect {...bind("category")}>
            {(Object.keys(CATEGORY_LABEL) as ExpenseCategory[]).map((k) => <option key={k} value={k}>{CATEGORY_LABEL[k]}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Payee / Vendor" required error={errors.payee} className="sm:col-span-2"><TextInput {...bind("payee")} placeholder="FleetPride Heavy Duty Truck Parts" /></Field>
        <Field label="Description" required error={errors.description} className="sm:col-span-2"><TextInput {...bind("description")} /></Field>
        <Field label="Asset">
          <NativeSelect {...bind("truckId")}>
            <option value="">Company General</option>
            {trucks.map((t) => <option key={t.id} value={t.id}>Unit {t.unitNumber}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Payment Method">
          <NativeSelect {...bind("method")}>{METHODS.map((m) => <option key={m}>{m}</option>)}</NativeSelect>
        </Field>
        <Field label="Amount ($)" required error={errors.amount}><TextInput inputMode="decimal" className="font-mono" {...bind("amount")} /></Field>
      </div>
    </Modal>
  );
}
