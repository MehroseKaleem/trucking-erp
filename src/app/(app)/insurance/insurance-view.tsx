"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CirclePlus, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import type { InsurancePolicy, PolicyUnit } from "@prisma/client";
import { PageHeader, TableCard, Td, Th } from "@/components/common/page-header";
import { Field, NativeSelect, TextArea, TextInput } from "@/components/common/form";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import { useForm } from "@/components/common/use-form";
import { ExpiryText } from "@/components/common/status";
import { PapersPanel } from "@/components/common/papers-panel";
import { savePolicy, type PolicyInput } from "@/app/actions/insurance";
import { POLICY_TYPES } from "@/lib/catalog";
import { expiryStatus, fmtDay, toDateInput, todayInCompanyTz } from "@/lib/dates";
import { centsToDollarsInput, formatMoney } from "@/lib/money";
import { monthLabel } from "@/lib/recurring-label";

type U = { id: string; unitNumber: string };
type Row = InsurancePolicy & {
  units: (PolicyUnit & { truck: { unitNumber: string } | null; trailer: { unitNumber: string } | null })[];
  thisMonth: { unitId: string; label: string; cents: number; owners: { name: string; cents: number }[] }[];
};

export function InsuranceView({ policies, trucks, trailers, month, canEdit }: { policies: Row[]; trucks: U[]; trailers: U[]; month: string; canEdit: boolean }) {
  const [form, setForm] = useState<{ id: string | null; values: PolicyInput } | null>(null);
  const sp = useSearchParams();
  const toForm = (p: Row): PolicyInput => ({
    carrier: p.carrier, policyNumber: p.policyNumber, type: p.type as "LIABILITY", startDate: toDateInput(p.startDate), endDate: toDateInput(p.endDate),
    premium: centsToDollarsInput(p.premiumCents), premiumPeriod: p.premiumPeriod as "MONTHLY", splitMethod: p.splitMethod as "EQUAL", notes: p.notes ?? "", active: p.active,
    units: p.units.map((u) => ({ key: u.truckId ? `T:${u.truckId}` : `R:${u.trailerId}`, addedOn: toDateInput(u.addedOn), removedOn: toDateInput(u.removedOn), amount: u.amountCents != null ? centsToDollarsInput(u.amountCents) : "", pct: u.bps != null ? String(u.bps / 100) : "" })),
  });
  useEffect(() => { const id = sp.get("open"); const p = id ? policies.find((x) => x.id === id) : null; if (p) setForm({ id: p.id, values: toForm(p) }); }, [sp, policies]);

  return (
    <>
      <PageHeader
        title="Insurance Policies"
        meta={["One policy can cover many trucks and trailers", "Premium split per unit, then per owner", `Recorded as an expense each month`]}
        actions={canEdit && <Button className="h-11 gap-2" onClick={() => setForm({ id: null, values: { carrier: "", policyNumber: "", type: "LIABILITY", startDate: todayInCompanyTz(), endDate: "", premium: "", premiumPeriod: "MONTHLY", splitMethod: "EQUAL", notes: "", active: true, units: [] } })}><Plus className="size-4" /> Add policy</Button>}
      />
      <TableCard>
        <table className="w-full min-w-[1100px]">
          <thead><tr><Th>Policy</Th><Th>Type</Th><Th>Term</Th><Th className="text-right">Premium</Th><Th>Covered units</Th><Th>{monthLabel(month)}: each unit / owner pays</Th><Th /></tr></thead>
          <tbody>
            {policies.length === 0 && <tr><td colSpan={7} className="py-12 text-center text-sm text-slate-400">No policies yet.</td></tr>}
            {policies.map((p) => {
              const ex = expiryStatus(p.endDate);
              return (
                <tr key={p.id} className={p.active ? "" : "opacity-50"}>
                  <Td><p className="font-semibold">{p.carrier}</p><p className="font-mono text-xs text-slate-500">{p.policyNumber}</p></Td>
                  <Td>{POLICY_TYPES[p.type as keyof typeof POLICY_TYPES] ?? p.type}</Td>
                  <Td className="text-sm"><p className="font-mono">{fmtDay(p.startDate)} – {fmtDay(p.endDate)}</p><ExpiryText tone={ex.tone}>{ex.label}</ExpiryText></Td>
                  <Td className="text-right font-mono">{formatMoney(p.premiumCents)}<p className="text-xs text-slate-500">{p.premiumPeriod === "YEARLY" ? "per year" : "per month"} · split {p.splitMethod.toLowerCase()}</p></Td>
                  <Td className="text-sm">{p.units.map((u) => <p key={u.id}>{u.truck ? `Unit ${u.truck.unitNumber}` : u.trailer?.unitNumber} <span className="text-xs text-slate-400">from {fmtDay(u.addedOn)}{u.removedOn ? ` to ${fmtDay(u.removedOn)}` : ""}</span></p>)}</Td>
                  <Td className="text-xs">{p.thisMonth.map((t) => <p key={t.unitId}><b>{t.label}</b> {formatMoney(t.cents)}{t.owners.length ? ` → ${t.owners.map((o) => `${o.name} ${formatMoney(o.cents)}`).join(", ")}` : ""}</p>)}</Td>
                  <Td className="text-right"><button onClick={() => setForm({ id: p.id, values: toForm(p) })} className="rounded p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Open policy"><Pencil className="size-4" /></button></Td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableCard>
      {form && <PolicyForm id={form.id} initial={form.values} trucks={trucks} trailers={trailers} canEdit={canEdit} onClose={() => setForm(null)} />}
    </>
  );
}

function PolicyForm({ id, initial, trucks, trailers, canEdit, onClose }: { id: string | null; initial: PolicyInput; trucks: U[]; trailers: U[]; canEdit: boolean; onClose: () => void }) {
  const { values: v, set, bind, errors, pending, submit } = useForm(initial);
  const units = v.units ?? [];
  const setUnit = (i: number, patch: Partial<PolicyInput["units"][number]>) => set("units", units.map((u, j) => (j === i ? { ...u, ...patch } : u)));
  const active = units.filter((u) => !u.removedOn).length || 1;
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={id ? `Policy ${initial.policyNumber}` : "Add insurance policy"} size="xl"
      footer={<><Button variant="outline" onClick={onClose}>{canEdit ? "Cancel" : "Close"}</Button>{canEdit && <Button disabled={pending} onClick={() => submit((x) => savePolicy(id, x), onClose)}>{pending && <Loader2 className="animate-spin" />} Save policy</Button>}</>}>
      <fieldset disabled={!canEdit} className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-4">
          <Field label="Insurance company" error={errors.carrier}><TextInput {...bind("carrier")} /></Field>
          <Field label="Policy number" error={errors.policyNumber}><TextInput className="font-mono" {...bind("policyNumber")} /></Field>
          <Field label="Type"><NativeSelect {...bind("type")}>{Object.entries(POLICY_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect></Field>
          <Field label="Premium ($)" error={errors.premium}><TextInput inputMode="decimal" className="font-mono" {...bind("premium")} /></Field>
          <Field label="Premium is"><NativeSelect {...bind("premiumPeriod")}><option value="MONTHLY">Monthly</option><option value="YEARLY">Yearly</option></NativeSelect></Field>
          <Field label="Start date" error={errors.startDate}><TextInput type="date" {...bind("startDate")} /></Field>
          <Field label="End date" hint="Makes a renewal task" error={errors.endDate}><TextInput type="date" {...bind("endDate")} /></Field>
          <Field label="Split the premium"><NativeSelect {...bind("splitMethod")}><option value="EQUAL">Equally between units</option><option value="AMOUNT">A set dollar amount per unit</option><option value="PERCENT">A % per unit</option></NativeSelect></Field>
        </div>
        <div className="rounded-xl border border-slate-200 p-4">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-bold tracking-wider text-slate-600 uppercase">Covered trucks &amp; trailers</p>
            <button type="button" onClick={() => set("units", [...units, { key: trucks[0] ? `T:${trucks[0].id}` : `R:${trailers[0]?.id}`, addedOn: v.startDate, removedOn: "", amount: "", pct: "" }])} className="flex items-center gap-1.5 text-sm font-semibold"><CirclePlus className="size-4" /> Add unit</button>
          </div>
          {units.map((u, i) => (
            <div key={i} className="mt-2 grid gap-2 sm:grid-cols-[180px_150px_150px_120px_32px]">
              <NativeSelect value={u.key} onChange={(e) => setUnit(i, { key: e.target.value })}>
                <optgroup label="Trucks">{trucks.map((t) => <option key={t.id} value={`T:${t.id}`}>Unit {t.unitNumber}</option>)}</optgroup>
                <optgroup label="Trailers">{trailers.map((t) => <option key={t.id} value={`R:${t.id}`}>{t.unitNumber}</option>)}</optgroup>
              </NativeSelect>
              <TextInput type="date" value={u.addedOn} onChange={(e) => setUnit(i, { addedOn: e.target.value })} title="Added on" />
              <TextInput type="date" value={u.removedOn ?? ""} onChange={(e) => setUnit(i, { removedOn: e.target.value })} title="Removed on (optional)" />
              {v.splitMethod === "AMOUNT" ? <TextInput inputMode="decimal" className="font-mono" placeholder="$ / month" value={u.amount ?? ""} onChange={(e) => setUnit(i, { amount: e.target.value })} />
                : v.splitMethod === "PERCENT" ? <TextInput inputMode="decimal" className="font-mono" placeholder="%" value={u.pct ?? ""} onChange={(e) => setUnit(i, { pct: e.target.value })} />
                  : <span className="self-center font-mono text-sm text-slate-500">{u.removedOn ? "—" : formatMoney(Math.round((Number(v.premium) || 0) * 100 / (v.premiumPeriod === "YEARLY" ? 12 : 1) / active))}</span>}
              <button type="button" onClick={() => set("units", units.filter((_, j) => j !== i))} className="text-slate-400 hover:text-red-600" aria-label="Remove unit"><Trash2 className="size-4" /></button>
            </div>
          ))}
          <p className="mt-2 text-xs text-slate-500">Columns: unit · added on · removed on (leave empty while covered) · share. Each unit&apos;s part is then split by its owner %.</p>
        </div>
        <Field label="Notes"><TextArea {...bind("notes")} /></Field>
      </fieldset>
      {id && <div className="mt-5"><PapersPanel entityType="InsurancePolicy" entityId={id} title="Policy papers (shown on every covered unit)" defaultCategory="Insurance" /></div>}
    </Modal>
  );
}
