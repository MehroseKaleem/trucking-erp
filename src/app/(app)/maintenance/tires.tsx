"use client";

import { useState } from "react";
import { Loader2, Plus } from "lucide-react";
import type { TireRecord } from "@prisma/client";
import { TableCard, Td, Th } from "@/components/common/page-header";
import { Field, FilterSelect, NativeSelect, TextInput } from "@/components/common/form";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import { useForm } from "@/components/common/use-form";
import { saveTire, type TireInput } from "@/app/actions/tires";
import { fmtDay, todayInCompanyTz } from "@/lib/dates";
import { formatMoney, formatNumber } from "@/lib/money";

export type TireRow = TireRecord & { truck: { unitNumber: string } };

export function TiresSection({ tires, trucks, canEdit }: { tires: TireRow[]; trucks: { id: string; unitNumber: string; odometer: number }[]; canEdit: boolean }) {
  const [unit, setUnit] = useState("");
  const [adding, setAdding] = useState(false);
  const rows = tires.filter((t) => !unit || t.truckId === unit);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <FilterSelect className="w-60" value={unit} onChange={(e) => setUnit(e.target.value)}>
          <option value="">All trucks</option>
          {trucks.map((t) => <option key={t.id} value={t.id}>Unit {t.unitNumber}</option>)}
        </FilterSelect>
        {canEdit && <Button className="h-11 gap-2" onClick={() => setAdding(true)}><Plus className="size-4" /> Record tire change</Button>}
      </div>
      <TableCard>
        <table className="w-full min-w-[900px]">
          <thead><tr><Th>Date</Th><Th>Unit</Th><Th>Axle</Th><Th>Position</Th><Th>Brand / Model</Th><Th className="text-right">Odometer</Th><Th className="text-right">Cost</Th><Th>Notes</Th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={8} className="py-10 text-center text-sm text-slate-400">No tire records yet.</td></tr>}
            {rows.map((t) => (
              <tr key={t.id}>
                <Td className="font-mono">{fmtDay(t.dateChanged)}</Td>
                <Td className="font-mono font-bold">Unit {t.truck.unitNumber}</Td>
                <Td className="font-mono">{t.axle}</Td>
                <Td>{t.side === "LEFT" ? "Left" : "Right"} · {t.position.toLowerCase()}</Td>
                <Td>{[t.brand, t.model].filter(Boolean).join(" ") || "—"}</Td>
                <Td className="text-right font-mono">{t.odometer != null ? `${formatNumber(t.odometer)} mi` : "—"}</Td>
                <Td className="text-right font-mono">{formatMoney(t.costCents)}</Td>
                <Td className="text-slate-600">{t.notes ?? ""}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>
      {adding && <TireForm trucks={trucks} onClose={() => setAdding(false)} />}
    </>
  );
}

function TireForm({ trucks, onClose }: { trucks: { id: string; unitNumber: string; odometer: number }[]; onClose: () => void }) {
  const { bind, errors, pending, submit, values, set } = useForm<TireInput>({
    truckId: trucks[0]?.id ?? "", axle: "1", side: "LEFT", position: "SINGLE", dateChanged: todayInCompanyTz(), cost: "", odometer: trucks[0] ? String(trucks[0].odometer) : "", brand: "", model: "", notes: "", addExpense: true,
  });
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="Record tire change" size="md"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={pending} onClick={() => submit(saveTire, onClose)}>{pending && <Loader2 className="animate-spin" />} Save</Button></>}>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Truck" error={errors.truckId}><NativeSelect {...bind("truckId")}>{trucks.map((t) => <option key={t.id} value={t.id}>Unit {t.unitNumber}</option>)}</NativeSelect></Field>
        <Field label="Axle" error={errors.axle}><NativeSelect {...bind("axle")}>{[1, 2, 3, 4, 5, 6].map((a) => <option key={a} value={a}>{a}{a === 1 ? " (steer)" : ""}</option>)}</NativeSelect></Field>
        <Field label="Side"><NativeSelect {...bind("side")}><option value="LEFT">Left</option><option value="RIGHT">Right</option></NativeSelect></Field>
        <Field label="Position"><NativeSelect {...bind("position")}><option value="SINGLE">Single</option><option value="INNER">Inner</option><option value="OUTER">Outer</option></NativeSelect></Field>
        <Field label="Date changed" error={errors.dateChanged}><TextInput type="date" {...bind("dateChanged")} /></Field>
        <Field label="Odometer" error={errors.odometer}><TextInput inputMode="numeric" className="font-mono" {...bind("odometer")} /></Field>
        <Field label="Brand"><TextInput {...bind("brand")} /></Field>
        <Field label="Model"><TextInput {...bind("model")} /></Field>
        <Field label="Cost ($)"><TextInput inputMode="decimal" className="font-mono" {...bind("cost")} /></Field>
        <Field label="Notes" className="sm:col-span-3"><TextInput {...bind("notes")} /></Field>
      </div>
      <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" className="size-4" checked={!!values.addExpense} onChange={(e) => set("addExpense", e.target.checked)} /> Record the cost as a Tire replacement expense</label>
    </Modal>
  );
}
