"use client";

import { useState } from "react";
import { Loader2, Pencil, Plus } from "lucide-react";
import type { Dispatcher } from "@prisma/client";
import { PageHeader } from "@/components/common/page-header";
import { Field, NativeSelect, TextInput } from "@/components/common/form";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import { useForm } from "@/components/common/use-form";
import { saveDispatcher, type DispatcherInput } from "@/app/actions/fleet";
import { formatBps, formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

type Row = Dispatcher & { trucks: { id: string; unitNumber: string }[]; loadsBooked: number; revenueCents: number; commissionCents: number };
type TruckOpt = { id: string; unitNumber: string; dispatcherId: string | null };

export function DispatchersView({ dispatchers, trucks, canEdit }: { dispatchers: Row[]; trucks: TruckOpt[]; canEdit: boolean }) {
  const [form, setForm] = useState<{ key: number; id: string | null; values: DispatcherInput } | null>(null);

  const open = (d?: Row) =>
    setForm({
      key: Date.now(),
      id: d?.id ?? null,
      values: d
        ? {
            name: d.name, email: d.email, phone: d.phone ?? "", commissionType: d.commissionType, active: d.active,
            commissionRate: d.commissionType === "PERCENT_GROSS" ? String(d.commissionRate / 100) : (d.commissionRate / 100).toFixed(2),
            truckIds: d.trucks.map((t) => t.id),
          }
        : { name: "", email: "", phone: "", commissionType: "PERCENT_GROSS", commissionRate: "4.5", truckIds: [], active: true },
    });

  return (
    <>
      <PageHeader
        title="Freight Dispatchers & Commissions"
        meta={[`${dispatchers.filter((d) => d.active).length} Active Dispatchers`, "Commission Tracking & Equipment Allocation"]}
        actions={
          canEdit && (
            <Button className="h-11 gap-2 px-5 text-[15px]" onClick={() => open()}>
              <Plus className="size-4" /> + Add Dispatcher
            </Button>
          )
        }
      />

      <div className="grid gap-6 md:grid-cols-2 2xl:grid-cols-3">
        {dispatchers.map((d) => (
          <article key={d.id} data-tilt="4" className={cn("rounded-xl border border-slate-200 bg-white p-6", !d.active && "opacity-60")}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="text-xl font-bold text-slate-900">{d.name}</h2>
                <p className="mt-1 text-sm break-words text-slate-500">
                  {d.phone ?? "—"} · <span className="break-all">{d.email}</span>
                </p>
                {!d.active && <p className="mt-1 text-xs font-semibold text-slate-500 uppercase">Inactive</p>}
              </div>
              <div className="flex items-start gap-2">
                <span className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-center text-sm font-semibold text-emerald-700">
                  {d.commissionType === "PERCENT_GROSS" ? (
                    <>{formatBps(d.commissionRate)}<br />Gross</>
                  ) : (
                    <>{formatMoney(d.commissionRate)}<br />/ load</>
                  )}
                </span>
                {canEdit && (
                  <button onClick={() => open(d)} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label={`Edit ${d.name}`}>
                    <Pencil className="size-4" />
                  </button>
                )}
              </div>
            </div>
            <div className="mt-5 grid grid-cols-3 gap-3 rounded-lg bg-slate-50 p-4 text-sm">
              <div>
                <p className="text-slate-500">Loads Booked</p>
                <p className="mt-1 font-mono font-bold text-slate-900">{d.loadsBooked}</p>
              </div>
              <div>
                <p className="text-slate-500">Revenue Generated</p>
                <p className="mt-1 font-mono font-bold text-slate-900">{formatMoney(d.revenueCents)}</p>
              </div>
              <div>
                <p className="text-slate-500">Commission Due</p>
                <p className="mt-1 font-mono font-bold text-emerald-600">{formatMoney(d.commissionCents)}</p>
              </div>
            </div>
            <p className="mt-5 text-sm font-medium text-slate-800">Assigned Power Units:</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {d.trucks.length === 0 && <span className="text-sm text-slate-400">None</span>}
              {d.trucks.map((t) => (
                <span key={t.id} className="rounded-md border border-slate-200 bg-slate-50 px-3 py-1 font-mono text-sm text-slate-800">
                  Unit {t.unitNumber}
                </span>
              ))}
            </div>
          </article>
        ))}
      </div>

      {form && <DispatcherForm key={form.key} id={form.id} initial={form.values} trucks={trucks} onClose={() => setForm(null)} />}
    </>
  );
}

function DispatcherForm({ id, initial, trucks, onClose }: { id: string | null; initial: DispatcherInput; trucks: TruckOpt[]; onClose: () => void }) {
  const { values: v, set, bind, errors, pending, submit } = useForm(initial);
  const toggle = (tid: string) => set("truckIds", v.truckIds.includes(tid) ? v.truckIds.filter((x) => x !== tid) : [...v.truckIds, tid]);

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={id ? `Edit Dispatcher — ${initial.name}` : "Add Freight Dispatcher"}
      size="md"
      footer={
        <>
          <Button variant="outline" className="h-10 px-5" onClick={onClose}>Cancel</Button>
          <Button className="h-10 px-5" disabled={pending} onClick={() => submit((x) => saveDispatcher(id, x), onClose)}>
            {pending && <Loader2 className="animate-spin" />} Save Dispatcher
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Dispatcher Name" required error={errors.name}><TextInput {...bind("name")} placeholder="Emily Watson" /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Email" required error={errors.email}><TextInput type="email" {...bind("email")} placeholder="emily.w@premiertransportgroup.com" /></Field>
          <Field label="Phone" error={errors.phone}><TextInput {...bind("phone")} placeholder="(817) 555-0192" /></Field>
          <Field label="Commission Type">
            <NativeSelect {...bind("commissionType")}>
              <option value="PERCENT_GROSS">% Gross Revenue</option>
              <option value="FLAT_PER_LOAD">Flat $ per Load</option>
            </NativeSelect>
          </Field>
          <Field label="Commission Rate (% or $)" required error={errors.commissionRate}>
            <TextInput inputMode="decimal" className="font-mono" {...bind("commissionRate")} />
          </Field>
        </div>
        <div>
          <p className="mb-2 text-sm font-medium text-slate-700">Assigned Power Units</p>
          <div className="flex flex-wrap gap-2">
            {trucks.map((t) => {
              const on = v.truckIds.includes(t.id);
              const other = !on && t.dispatcherId && t.dispatcherId !== id;
              return (
                <button
                  type="button"
                  key={t.id}
                  onClick={() => toggle(t.id)}
                  title={other ? "Currently assigned to another dispatcher — selecting moves it" : undefined}
                  className={cn("rounded-md border px-3 py-1.5 font-mono text-sm", on ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50", other && "border-dashed")}
                >
                  Unit {t.unitNumber}
                </button>
              );
            })}
          </div>
        </div>
        {id && (
          <Field label="Status">
            <NativeSelect value={v.active ? "1" : "0"} onChange={(e) => set("active", e.target.value === "1")}>
              <option value="1">Active</option>
              <option value="0">Inactive</option>
            </NativeSelect>
          </Field>
        )}
      </div>
    </Modal>
  );
}
