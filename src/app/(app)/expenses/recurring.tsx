"use client";

import { useState } from "react";
import { Loader2, Pencil, Plus } from "lucide-react";
import type { RecurringExpense } from "@prisma/client";
import { TableCard, Td, Th } from "@/components/common/page-header";
import { Field, NativeSelect, TextInput } from "@/components/common/form";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import { useForm } from "@/components/common/use-form";
import { useLabel, useOptions } from "@/components/common/lists-context";
import { saveRecurring, type RecurringInput } from "@/app/actions/recurring";
import { centsToDollarsInput, formatMoney } from "@/lib/money";
import { todayInCompanyTz } from "@/lib/dates";

type U = { id: string; unitNumber: string };

export function RecurringSection({ rows, trucks, trailers, canEdit }: { rows: RecurringExpense[]; trucks: U[]; trailers: U[]; canEdit: boolean }) {
  const [form, setForm] = useState<{ key: number; id: string | null; values: RecurringInput } | null>(null);
  const label = useLabel();
  const unit = (r: RecurringExpense) => (r.truckId ? `Unit ${trucks.find((t) => t.id === r.truckId)?.unitNumber}` : r.trailerId ? `Trailer ${trailers.find((t) => t.id === r.trailerId)?.unitNumber}` : "Company (split by company %)");
  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="text-sm text-slate-600">Each month these are recorded as expenses automatically. A month already recorded is never added twice.</p>
        {canEdit && <Button className="gap-2" onClick={() => setForm({ key: Date.now(), id: null, values: { name: "", category: "TRUCK_PAYMENT", payee: "", amount: "", truckId: "", trailerId: "", dayOfMonth: "1", startMonth: todayInCompanyTz().slice(0, 7), endMonth: "", active: true } })}><Plus className="size-4" /> Add monthly expense</Button>}
      </div>
      <TableCard>
        <table className="w-full min-w-[800px]">
          <thead><tr><Th>Name</Th><Th>Category</Th><Th>Payee</Th><Th>Unit</Th><Th>Day</Th><Th>From – to</Th><Th className="text-right">Monthly</Th><Th /></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={8} className="py-10 text-center text-sm text-slate-400">None yet. Example: truck payment, ELD subscription, $2,000 safety contractor.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id} className={r.active ? "" : "opacity-50"}>
                <Td className="font-semibold">{r.name}</Td>
                <Td>{label("EXPENSE_CATEGORY", r.category)}</Td>
                <Td>{r.payee}</Td>
                <Td>{unit(r)}</Td>
                <Td className="font-mono">{r.dayOfMonth}</Td>
                <Td className="font-mono">{r.startMonth} – {r.endMonth ?? "ongoing"}</Td>
                <Td className="text-right font-mono font-bold">{formatMoney(r.amountCents)}</Td>
                <Td className="text-right">{canEdit && <button className="rounded p-1.5 text-slate-400 hover:bg-slate-100" onClick={() => setForm({ key: Date.now(), id: r.id, values: { name: r.name, category: r.category, payee: r.payee, amount: centsToDollarsInput(r.amountCents), truckId: r.truckId ?? "", trailerId: r.trailerId ?? "", dayOfMonth: String(r.dayOfMonth), startMonth: r.startMonth, endMonth: r.endMonth ?? "", active: r.active } })} aria-label="Edit"><Pencil className="size-4" /></button>}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>
      {form && <RecForm key={form.key} id={form.id} initial={form.values} trucks={trucks} trailers={trailers} onClose={() => setForm(null)} />}
    </>
  );
}

function RecForm({ id, initial, trucks, trailers, onClose }: { id: string | null; initial: RecurringInput; trucks: U[]; trailers: U[]; onClose: () => void }) {
  const { bind, errors, pending, submit, values, set } = useForm(initial);
  const cats = useOptions("EXPENSE_CATEGORY", initial.category);
  const asset = values.truckId ? `T:${values.truckId}` : values.trailerId ? `R:${values.trailerId}` : "";
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={id ? "Edit monthly expense" : "Add monthly expense"} size="md"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={pending} onClick={() => submit((x) => saveRecurring(id, x), onClose)}>{pending && <Loader2 className="animate-spin" />} Save</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" error={errors.name}><TextInput {...bind("name")} placeholder="Unit 101 truck payment" /></Field>
        <Field label="Category"><NativeSelect {...bind("category")}>{cats.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}</NativeSelect></Field>
        <Field label="Payee" error={errors.payee}><TextInput {...bind("payee")} /></Field>
        <Field label="Monthly amount ($)" error={errors.amount}><TextInput inputMode="decimal" className="font-mono" {...bind("amount")} /></Field>
        <Field label="Truck / trailer">
          <NativeSelect value={asset} onChange={(e) => { const [k, v] = e.target.value.split(":"); set("truckId", k === "T" ? v : ""); set("trailerId", k === "R" ? v : ""); }}>
            <option value="">Company (no unit)</option>
            {trucks.map((t) => <option key={t.id} value={`T:${t.id}`}>Unit {t.unitNumber}</option>)}
            {trailers.map((t) => <option key={t.id} value={`R:${t.id}`}>Trailer {t.unitNumber}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Day of month" error={errors.dayOfMonth}><TextInput inputMode="numeric" {...bind("dayOfMonth")} /></Field>
        <Field label="First month" error={errors.startMonth}><TextInput type="month" {...bind("startMonth")} /></Field>
        <Field label="Last month (optional)" error={errors.endMonth}><TextInput type="month" {...bind("endMonth")} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4" checked={!!values.active} onChange={(e) => set("active", e.target.checked)} /> Active</label>
      </div>
    </Modal>
  );
}
