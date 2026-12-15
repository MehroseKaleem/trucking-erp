"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useSearchParams } from "next/navigation";
import { Download, Lock, Loader2, Pencil, Plus, Repeat, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { Expense, RecurringExpense } from "@prisma/client";
import { useLabel, useOptions } from "@/components/common/lists-context";
import { RecurringSection } from "./recurring";
import { PageHeader, StatCard, TableCard, Td, Th } from "@/components/common/page-header";
import { Field, FilterSelect, NativeSelect, SearchInput, TextInput } from "@/components/common/form";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import { useForm } from "@/components/common/use-form";
import { downloadCsv } from "@/components/loads/load-utils";
import { deleteExpense, saveExpense, type ExpenseInput } from "@/app/actions/costs";
import { centsToDollarsInput, formatMoney } from "@/lib/money";
import { fmtDay, toDateInput, todayInCompanyTz } from "@/lib/dates";

type Row = Expense & { truck: { unitNumber: string } | null; trailer: { unitNumber: string } | null };
type Pair = { id: string; truckAId: string; truckBId: string; truckA: { unitNumber: string }; truckB: { unitNumber: string } };
const SOURCE_LABEL: Record<string, string> = { FUEL: "From a fuel receipt", MAINTENANCE: "From Maintenance", INSURANCE: "Insurance policy premium", RECURRING: "Monthly repeating expense", FACTORING: "Factoring fee", TIRE: "From a tire record" };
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

export function ExpensesView({
  expenses, trucks, trailers, pairs, recurring, canEdit,
}: { expenses: Row[]; trucks: { id: string; unitNumber: string }[]; trailers: { id: string; unitNumber: string }[]; pairs: Pair[]; recurring: RecurringExpense[]; canEdit: boolean }) {
  const label = useLabel();
  const cats = useOptions("EXPENSE_CATEGORY");
  const [tab, setTab] = useState<"ledger" | "recurring">("ledger");
  const sp = useSearchParams();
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
        (!unit || (unit === "GENERAL" ? !e.truckId && !e.trailerId : e.truckId === unit || e.trailerId === unit)) &&
        (!n || [e.payee, e.description, e.method, e.truck?.unitNumber, e.trailer?.unitNumber, label("EXPENSE_CATEGORY", e.category)].filter(Boolean).join(" ").toLowerCase().includes(n)),
    );
  }, [expenses, q, cat, unit, period, label]);

  useEffect(() => {
    const id = sp.get("open");
    const e = id ? expenses.find((x) => x.id === id) : null;
    if (e) { setPeriod("ALL"); setQ(e.payee); }
  }, [sp, expenses]);

  const total = rows.reduce((s, e) => s + e.amountCents, 0);
  const byCat = [...new Set(rows.map((e) => e.category))]
    .map((k) => ({ k, cents: rows.filter((e) => e.category === k).reduce((s, e) => s + e.amountCents, 0) }))
    .filter((x) => x.cents > 0)
    .sort((a, b) => b.cents - a.cents);
  const sum = (ks: string[]) => rows.filter((e) => ks.includes(e.category)).reduce((s, e) => s + e.amountCents, 0);
  // Totals by truck pair first, then each truck; trucks not in a pair under "Other trucks".
  const truckSum = (id: string, fuel: boolean) => rows.filter((e) => e.truckId === id && (fuel ? e.category === "FUEL" : e.category !== "FUEL")).reduce((s, e) => s + e.amountCents, 0);
  const paired = new Set(pairs.flatMap((p) => [p.truckAId, p.truckBId]));
  const pairGroups = [
    ...pairs.map((p) => ({ name: `#${p.truckA.unitNumber} / #${p.truckB.unitNumber}`, units: [p.truckAId, p.truckBId].map((id, i) => ({ name: `#${i ? p.truckB.unitNumber : p.truckA.unitNumber}`, fuel: truckSum(id, true), other: truckSum(id, false) })) })),
    { name: "Other trucks", units: trucks.filter((t) => !paired.has(t.id)).map((t) => ({ name: `#${t.unitNumber}`, fuel: truckSum(t.id, true), other: truckSum(t.id, false) })).filter((u) => u.fuel || u.other) },
  ].filter((g) => g.units.length);

  const open = (e?: Row) =>
    setForm({
      key: Date.now(),
      id: e?.id ?? null,
      values: e
        ? { date: toDateInput(e.date), category: e.category, payee: e.payee, description: e.description, truckId: e.truckId ?? "", trailerId: e.trailerId ?? "", method: e.method, amount: centsToDollarsInput(e.amountCents) }
        : { date: todayInCompanyTz(), category: "OTHER", payee: "", description: "", truckId: "", trailerId: "", method: "ACH", amount: "" },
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
      rows.map((e) => [fmtDay(e.date), label("EXPENSE_CATEGORY", e.category), e.payee, e.description, e.truck ? `Unit ${e.truck.unitNumber}` : e.trailer ? `Trailer ${e.trailer.unitNumber}` : "Company General", e.method, (e.amountCents / 100).toFixed(2)]),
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

      <div className="mb-6 flex h-11 w-fit items-center rounded-lg border border-slate-200 bg-slate-100 p-1">
        <button onClick={() => setTab("ledger")} className={`h-full rounded-md px-4 text-sm ${tab === "ledger" ? "bg-white font-medium shadow-sm" : "text-slate-600"}`}>Expenses</button>
        <button onClick={() => setTab("recurring")} className={`flex h-full items-center gap-1.5 rounded-md px-4 text-sm ${tab === "recurring" ? "bg-white font-medium shadow-sm" : "text-slate-600"}`}><Repeat className="size-3.5" /> Monthly repeating ({recurring.filter((r) => r.active).length})</button>
      </div>
      {tab === "recurring" ? <RecurringSection rows={recurring} trucks={trucks} trailers={trailers} canEdit={canEdit} /> : <>
      <div className="mb-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total Expenses" value={formatMoney(total)} sub={`${rows.length} entries · ${PERIODS.find((p) => p.v === period)?.label}`} />
        <StatCard label="Fuel / Non-fuel" value={formatMoney(sum(["FUEL", "REEFER_FUEL"]))} sub={`Non-fuel (DEF, oil, store): ${formatMoney(sum(["NON_FUEL"]))}`} />
        <StatCard label="Repairs, Tires & Maintenance" value={formatMoney(sum(["REPAIRS_MAINTENANCE", "TIRES"]))} sub="Parts, PM and shop labor" />
        <StatCard label="Fixed Costs" value={formatMoney(sum(["TRUCK_PAYMENT", "TRAILER_PAYMENT", "INSURANCE", "PERMITS_LICENSES", "REGISTRATION", "ELD_SOFTWARE", "UCR"]))} sub="Payments, insurance, permits, ELD" />
      </div>

      {byCat.length > 0 && (
        <section className="mb-6 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-3 font-bold text-slate-900">Spend by Category</h2>
          <ul className="grid gap-x-8 gap-y-3 md:grid-cols-2">
            {byCat.map((c) => (
              <li key={c.k}>
                <div className="flex justify-between text-sm">
                  <button onClick={() => setCat(c.k)} className="text-slate-700 hover:underline">{label("EXPENSE_CATEGORY", c.k)}</button>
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

      {pairGroups.length > 0 && (
        <section className="mb-6 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-1 font-bold text-slate-900">Expenses by truck pair</h2>
          <p className="mb-3 text-sm text-slate-500">Pair totals first, then each truck (this period)</p>
          <table className="w-full max-w-2xl text-sm">
            <thead><tr className="text-left text-xs font-bold text-slate-500 uppercase"><th className="py-1.5">Pair / truck</th><th className="py-1.5 text-right">Fuel</th><th className="py-1.5 text-right">Other expenses</th><th className="py-1.5 text-right">Pair total</th></tr></thead>
            <tbody>
              {pairGroups.map((g) => (
                <PairRows key={g.name} name={g.name} units={g.units} />
              ))}
            </tbody>
          </table>
        </section>
      )}

      <div className="mb-4 grid gap-3 md:grid-cols-[1fr_170px_190px_160px]">
        <SearchInput placeholder="Search payee, description, method…" value={q} onChange={(e) => setQ(e.target.value)} />
        <FilterSelect value={period} onChange={(e) => setPeriod(e.target.value)}>
          {PERIODS.map((p) => <option key={p.v} value={p.v}>{p.label}</option>)}
        </FilterSelect>
        <FilterSelect value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">All Categories</option>
          {cats.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
        </FilterSelect>
        <FilterSelect value={unit} onChange={(e) => setUnit(e.target.value)}>
          <option value="">All Assets</option>
          <option value="GENERAL">Company General</option>
          {trucks.map((t) => <option key={t.id} value={t.id}>Unit {t.unitNumber}</option>)}
          {trailers.map((t) => <option key={t.id} value={t.id}>Trailer {t.unitNumber}</option>)}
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
                <Td className="text-slate-900">{label("EXPENSE_CATEGORY", e.category)}{e.source && <p className="text-[11px] text-slate-400">{SOURCE_LABEL[e.source] ?? e.source}</p>}</Td>
                <Td className="max-w-[180px] font-medium text-slate-900">{e.payee}</Td>
                <Td className="max-w-[340px] truncate text-slate-600" >{e.description}</Td>
                <Td className="font-mono text-sm">{e.truck ? `Unit ${e.truck.unitNumber}` : e.trailer ? `Trailer ${e.trailer.unitNumber}` : <span className="text-slate-400">Company General</span>}</Td>
                <Td className="font-mono text-sm text-slate-500">{e.method}</Td>
                <Td className="text-right font-mono font-bold text-slate-900">{formatMoney(e.amountCents)}</Td>
                {canEdit && (
                  <Td className="text-right whitespace-nowrap">
                    {e.source === "FUEL" || e.source === "MAINTENANCE" ? (
                      <span className="inline-flex items-center gap-1 text-xs text-slate-400" title={`Edit it in ${e.source === "FUEL" ? "Fuel & Mileage" : "Maintenance"}`}><Lock className="size-3.5" /> linked</span>
                    ) : (
                      <>
                        <button onClick={() => open(e)} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Edit expense"><Pencil className="size-4" /></button>
                        <button disabled={pending} onClick={() => remove(e)} className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="Delete expense"><Trash2 className="size-4" /></button>
                      </>
                    )}
                  </Td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>

      </>}
      {form && <ExpenseForm key={form.key} id={form.id} initial={form.values} trucks={trucks} trailers={trailers} onClose={() => setForm(null)} />}
    </>
  );
}

function PairRows({ name, units }: { name: string; units: { name: string; fuel: number; other: number }[] }) {
  return (
    <>
      {units.map((u) => <tr key={u.name} className="border-t border-slate-100 font-mono text-slate-600"><td className="py-1.5 pl-3 font-sans">{u.name}</td><td className="py-1.5 text-right">{formatMoney(u.fuel)}</td><td className="py-1.5 text-right">{formatMoney(u.other)}</td><td /></tr>)}
      <tr className="border-t border-slate-200 font-mono font-bold"><td className="py-2 font-sans">{name}</td><td className="py-2 text-right">{formatMoney(units.reduce((s, u) => s + u.fuel, 0))}</td><td className="py-2 text-right">{formatMoney(units.reduce((s, u) => s + u.other, 0))}</td><td className="py-2 text-right">{formatMoney(units.reduce((s, u) => s + u.fuel + u.other, 0))}</td></tr>
    </>
  );
}

function ExpenseForm({ id, initial, trucks, trailers, onClose }: { id: string | null; initial: ExpenseInput; trucks: { id: string; unitNumber: string }[]; trailers: { id: string; unitNumber: string }[]; onClose: () => void }) {
  const { bind, errors, pending, submit, values, set } = useForm(initial);
  const cats = useOptions("EXPENSE_CATEGORY", initial.category);
  const asset = values.truckId ? `T:${values.truckId}` : values.trailerId ? `R:${values.trailerId}` : "";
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
            {cats.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Payee / Vendor" required error={errors.payee} className="sm:col-span-2"><TextInput {...bind("payee")} placeholder="FleetPride Heavy Duty Truck Parts" /></Field>
        <Field label="Description" required error={errors.description} className="sm:col-span-2"><TextInput {...bind("description")} /></Field>
        <Field label="Truck / trailer" hint="No unit = company cost, split by company ownership %">
          <NativeSelect value={asset} onChange={(e) => { const [k, id] = e.target.value.split(":"); set("truckId", k === "T" ? id : ""); set("trailerId", k === "R" ? id : ""); }}>
            <option value="">Company General</option>
            <optgroup label="Trucks">{trucks.map((t) => <option key={t.id} value={`T:${t.id}`}>Unit {t.unitNumber}</option>)}</optgroup>
            <optgroup label="Trailers">{trailers.map((t) => <option key={t.id} value={`R:${t.id}`}>Trailer {t.unitNumber}</option>)}</optgroup>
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
