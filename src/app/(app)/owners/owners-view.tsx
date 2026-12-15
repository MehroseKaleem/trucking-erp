"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { FileDown, Loader2, Pencil, Plus, Printer } from "lucide-react";
import type { Owner } from "@prisma/client";
import { PageHeader, TableCard, Td, Th } from "@/components/common/page-header";
import { Field, TextArea, TextInput } from "@/components/common/form";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import { useForm } from "@/components/common/use-form";
import { saveOwner, type OwnerInput } from "@/app/actions/owners";
import { addDaysStr, weekStartOf } from "@/lib/pay-schedule";
import { fmtDay, todayInCompanyTz } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

const NONE = "__none__";
type Share = { id: string; scope: string; truckId: string | null; trailerId: string | null; ownerId: string; bps: number; category: string | null; effectiveFrom: string; effectiveTo: string | null };
type Pnl = { owners: { id: string; name: string }[]; rows: { row: string; section: "REVENUE" | "COST"; cents: number; byOwner: Record<string, number> }[]; revenue: number; costs: number; net: number; netByOwner: Record<string, number> };

export function OwnersView({ month, owners, shares, trucks, trailers, pnl, canEdit }: { month: string; owners: Owner[]; shares: Share[]; trucks: { id: string; unitNumber: string }[]; trailers: { id: string; unitNumber: string }[]; pnl: Pnl; canEdit: boolean }) {
  const [form, setForm] = useState<{ id: string | null; values: OwnerInput } | null>(null);
  const router = useRouter();
  const pathname = usePathname();
  const week = addDaysStr(weekStartOf(todayInCompanyTz()), -7);
  const unit = (s: Share) => (s.scope === "COMPANY" ? "Company (costs with no truck)" : s.truckId ? `Unit ${trucks.find((t) => t.id === s.truckId)?.unitNumber}` : trailers.find((t) => t.id === s.trailerId)?.unitNumber ?? "—");
  const cols = [...pnl.owners.filter((o) => pnl.rows.some((r) => r.byOwner[o.id])), { id: NONE, name: "No owner assigned" }];

  return (
    <>
      <PageHeader
        title="Owners & Owner P&L"
        meta={["Every truck and trailer can have owners by %", "Owners are optional — nothing is ever blocked", "Owner columns + “No owner assigned” = company total"]}
        actions={canEdit && <Button className="h-11 gap-2" onClick={() => setForm({ id: null, values: { name: "", email: "", phone: "", address: "", taxId: "", notes: "", active: true } })}><Plus className="size-4" /> Add owner</Button>}
      />

      <section className="mb-6 rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-bold text-slate-900">Monthly owner P&amp;L</h2>
            <p className="text-sm text-slate-500">Each money line is split by the owners of its truck or trailer; lines with no unit use the company %.</p>
          </div>
          <div className="flex items-end gap-2">
            <Field label="Month" className="w-44"><TextInput type="month" value={month} onChange={(e) => e.target.value && router.replace(`${pathname}?month=${e.target.value}`)} /></Field>
            <a href={`/print/pnl?from=${month}-01&to=${new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10)}&cols=owners`} target="_blank" rel="noreferrer"><Button variant="outline" className="gap-2"><Printer className="size-4" /> Print / PDF</Button></a>
          </div>
        </div>
        <TableCard>
          <table className="w-full min-w-[800px] text-sm">
            <thead><tr><Th>Item</Th><Th className="text-right">Company total</Th>{cols.map((c) => <Th key={c.id} className="text-right">{c.name}</Th>)}</tr></thead>
            <tbody>
              {pnl.rows.length === 0 && <tr><td colSpan={2 + cols.length} className="py-10 text-center text-slate-400">No money lines this month.</td></tr>}
              {pnl.rows.map((r) => (
                <tr key={`${r.section}-${r.row}`}>
                  <Td>{r.row}</Td>
                  <Td className={cn("text-right font-mono", r.section === "COST" && "text-red-600")}>{r.section === "COST" ? `(${formatMoney(r.cents)})` : formatMoney(r.cents)}</Td>
                  {cols.map((c) => <Td key={c.id} className={cn("text-right font-mono", r.section === "COST" && "text-red-600")}>{r.section === "COST" ? `(${formatMoney(r.byOwner[c.id] ?? 0)})` : formatMoney(r.byOwner[c.id] ?? 0)}</Td>)}
                </tr>
              ))}
              <tr className="font-bold">
                <Td>Profit or loss</Td>
                <Td className={cn("text-right font-mono", pnl.net < 0 && "text-red-600")}>{formatMoney(pnl.net)}</Td>
                {cols.map((c) => <Td key={c.id} className={cn("text-right font-mono", (pnl.netByOwner[c.id] ?? 0) < 0 && "text-red-600")}>{formatMoney(pnl.netByOwner[c.id] ?? 0)}</Td>)}
              </tr>
            </tbody>
          </table>
        </TableCard>
      </section>

      <TableCard>
        <table className="w-full min-w-[1000px]">
          <thead><tr><Th>Owner</Th><Th>Contact</Th><Th>Owns (current)</Th><Th>Papers</Th><Th className="text-right">Actions</Th></tr></thead>
          <tbody>
            {owners.length === 0 && <tr><td colSpan={5} className="py-10 text-center text-sm text-slate-400">No owners yet. Add one, then set owners on each truck or trailer (Trucks page → owners button) and the company % in Settings.</td></tr>}
            {owners.map((o) => {
              const mine = shares.filter((s) => s.ownerId === o.id && !s.effectiveTo);
              return (
                <tr key={o.id} className={cn(!o.active && "opacity-50")}>
                  <Td className="font-semibold">{o.name}</Td>
                  <Td className="text-sm">{[o.phone, o.email].filter(Boolean).join(" · ") || "—"}</Td>
                  <Td className="text-sm">{mine.length ? mine.map((s) => <p key={s.id}>{unit(s)}: {s.bps / 100}%{s.category ? ` of ${s.category.toLowerCase().replace(/_/g, " ")}` : ""} <span className="text-xs text-slate-400">since {fmtDay(new Date(`${s.effectiveFrom}T00:00:00Z`))}</span></p>) : <span className="text-slate-400">Nothing yet</span>}</Td>
                  <Td className="text-sm">
                    <Link className="block font-semibold text-slate-800 hover:underline" href={`/print/owner/${o.id}?month=${month}`} target="_blank">Monthly P&amp;L &amp; expense bill</Link>
                    <Link className="block font-semibold text-slate-800 hover:underline" href={`/print/owner/${o.id}?week=${week}`} target="_blank">Weekly statement (week of {fmtDay(new Date(`${week}T00:00:00Z`))})</Link>
                    <a className="inline-flex items-center gap-1 text-xs text-slate-500 hover:underline" href={`/api/owner-statement/${o.id}?week=${week}`} target="_blank" rel="noreferrer"><FileDown className="size-3" /> with rate cons (PDF)</a>
                  </Td>
                  <Td className="text-right">{canEdit && <button onClick={() => setForm({ id: o.id, values: { name: o.name, email: o.email ?? "", phone: o.phone ?? "", address: o.address ?? "", taxId: o.taxId ?? "", notes: o.notes ?? "", active: o.active } })} className="rounded p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Edit owner"><Pencil className="size-4" /></button>}</Td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableCard>
      {form && <OwnerForm id={form.id} initial={form.values} onClose={() => setForm(null)} />}
    </>
  );
}

function OwnerForm({ id, initial, onClose }: { id: string | null; initial: OwnerInput; onClose: () => void }) {
  const { bind, values, set, errors, pending, submit } = useForm(initial);
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={id ? "Edit owner" : "Add owner"} size="md"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={pending} onClick={() => submit((x) => saveOwner(id, x), onClose)}>{pending && <Loader2 className="animate-spin" />} Save</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" error={errors.name} className="sm:col-span-2"><TextInput {...bind("name")} /></Field>
        <Field label="Phone"><TextInput {...bind("phone")} /></Field>
        <Field label="Email" error={errors.email}><TextInput {...bind("email")} /></Field>
        <Field label="Address" className="sm:col-span-2"><TextInput {...bind("address")} /></Field>
        <Field label="Tax ID"><TextInput className="font-mono" {...bind("taxId")} /></Field>
        <label className="mt-7 flex items-center gap-2 text-sm"><input type="checkbox" className="size-4" checked={!!values.active} onChange={(e) => set("active", e.target.checked)} /> Active</label>
        <Field label="Notes" className="sm:col-span-2"><TextArea {...bind("notes")} /></Field>
      </div>
    </Modal>
  );
}
