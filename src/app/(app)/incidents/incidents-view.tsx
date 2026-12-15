"use client";

import { useState } from "react";
import { Loader2, Plus } from "lucide-react";
import type { Incident } from "@prisma/client";
import { PageHeader, TableCard, Td, Th } from "@/components/common/page-header";
import { Field, NativeSelect, TextArea, TextInput } from "@/components/common/form";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import { useForm } from "@/components/common/use-form";
import { saveIncident, type IncidentInput } from "@/app/actions/incidents";
import { fmtDateTime } from "@/lib/dates";
import { formatMoney } from "@/lib/money";

type Row = Incident & { load: { loadNumber: string } | null };
type O = { id: string; name?: string; unitNumber?: string; loadNumber?: string };
const KIND = { LATE: "Late arrival", CANCELLATION: "Cancellation", OTHER: "Other" } as const;

export function IncidentsView({ rows, drivers, trucks, loads, money }: { rows: Row[]; drivers: O[]; trucks: O[]; loads: O[]; money: boolean }) {
  const [adding, setAdding] = useState(false);
  const name = (list: O[], id: string | null) => (id ? list.find((x) => x.id === id) : null);
  return (
    <>
      <PageHeader title="Incidents & Load Delays" meta={["Late arrivals, cancellations and other incidents", money ? "Money impact visible to management" : "Money impact is visible to management only"]} actions={<Button className="h-11 gap-2" onClick={() => setAdding(true)}><Plus className="size-4" /> Report incident</Button>} />
      <TableCard>
        <table className="w-full min-w-[900px]">
          <thead><tr><Th>When</Th><Th>Kind</Th><Th>Driver / unit / load</Th><Th>Cause</Th><Th className="text-right">Minutes late</Th>{money && <Th className="text-right">Money impact</Th>}</tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} className="py-10 text-center text-sm text-slate-400">No incidents reported.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id}>
                <Td className="text-sm">{fmtDateTime(r.createdAt)}</Td>
                <Td>{KIND[r.kind as keyof typeof KIND]}</Td>
                <Td className="text-sm">{[name(drivers, r.driverId)?.name, name(trucks, r.truckId) ? `Unit ${name(trucks, r.truckId)?.unitNumber}` : null, r.load?.loadNumber].filter(Boolean).join(" · ") || "—"}</Td>
                <Td className="text-sm">{r.cause}</Td>
                <Td className="text-right font-mono">{r.minutesLate ?? "—"}</Td>
                {money && <Td className="text-right font-mono">{formatMoney(r.lateFeeCents + r.cancellationCostCents + r.lostRevenueCents)}</Td>}
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>
      {adding && <IncidentForm drivers={drivers} trucks={trucks} loads={loads} money={money} onClose={() => setAdding(false)} />}
    </>
  );
}

function IncidentForm({ drivers, trucks, loads, money, onClose }: { drivers: O[]; trucks: O[]; loads: O[]; money: boolean; onClose: () => void }) {
  const { bind, errors, pending, submit } = useForm<IncidentInput>({ kind: "LATE", driverId: "", truckId: "", loadId: "", cause: "", scheduledAt: "", actualAt: "", lateFee: "", cancellationCost: "", lostRevenue: "", notes: "" });
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="Report incident" size="lg" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={pending} onClick={() => submit((x) => saveIncident(null, x), onClose)}>{pending && <Loader2 className="animate-spin" />} Save</Button></>}>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Kind"><NativeSelect {...bind("kind")}>{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect></Field>
        <Field label="Driver"><NativeSelect {...bind("driverId")}><option value="">—</option>{drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</NativeSelect></Field>
        <Field label="Unit"><NativeSelect {...bind("truckId")}><option value="">—</option>{trucks.map((t) => <option key={t.id} value={t.id}>Unit {t.unitNumber}</option>)}</NativeSelect></Field>
        <Field label="Load"><NativeSelect {...bind("loadId")}><option value="">—</option>{loads.map((l) => <option key={l.id} value={l.id}>{l.loadNumber}</option>)}</NativeSelect></Field>
        <Field label="Scheduled arrival"><TextInput type="datetime-local" {...bind("scheduledAt")} /></Field>
        <Field label="Actual arrival"><TextInput type="datetime-local" {...bind("actualAt")} /></Field>
        <Field label="Cause" error={errors.cause} className="sm:col-span-3"><TextInput {...bind("cause")} /></Field>
        {money && <>
          <Field label="Late fee ($)"><TextInput inputMode="decimal" {...bind("lateFee")} /></Field>
          <Field label="Cancellation cost ($)"><TextInput inputMode="decimal" {...bind("cancellationCost")} /></Field>
          <Field label="Lost revenue ($)"><TextInput inputMode="decimal" {...bind("lostRevenue")} /></Field>
        </>}
        <Field label="Notes" className="sm:col-span-3"><TextArea {...bind("notes")} /></Field>
      </div>
    </Modal>
  );
}
