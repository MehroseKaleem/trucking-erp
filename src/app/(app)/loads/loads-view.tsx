"use client";

import { useMemo, useState } from "react";
import { Download, Pencil, Plus, Trash2 } from "lucide-react";
import type { EquipmentType, LoadStatus } from "@prisma/client";
import { PageHeader, TableCard, Td, Th } from "@/components/common/page-header";
import { FilterSelect, SearchInput } from "@/components/common/form";
import { Button } from "@/components/ui/button";
import { EQUIPMENT_LABEL, LOAD_STATUS_LABEL, LoadStatusText } from "@/components/common/status";
import { DispatchDialog, type DispatchLoad } from "@/components/loads/dispatch-dialog";
import { LoadForm, emptyLoadForm, type LoadFormValues } from "@/components/loads/load-form";
import { LoadDetails } from "@/components/loads/load-details";
import { PRIMARY_ACTION, useLoadActions } from "@/components/loads/use-load-actions";
import { cityState, destinationOf, downloadCsv, originOf, toDispatchLoad, toFormValues } from "@/components/loads/load-utils";
import { fmtAppt } from "@/lib/dates";
import { formatMoney, formatNumber, formatPerMile } from "@/lib/money";
import type { CustomerOption, DispatchResources, LoadRow } from "@/lib/queries";

export type LoadPerms = { edit: boolean; dispatch: boolean; status: boolean; ar: boolean };

const STATUS_FILTERS: LoadStatus[] = ["AVAILABLE", "BOOKED", "AT_PICKUP", "IN_TRANSIT", "DELIVERED", "INVOICED", "PAID"];

export function LoadsView({
  loads,
  customers,
  resources,
  perms,
  initialStatus,
}: {
  loads: LoadRow[];
  customers: CustomerOption[];
  resources: DispatchResources;
  perms: LoadPerms;
  initialStatus?: string;
}) {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<string>(initialStatus ?? "");
  const [equip, setEquip] = useState<string>("");
  const [form, setForm] = useState<{ key: number; values: LoadFormValues; id?: string; number?: string } | null>(null);
  const [dispatching, setDispatching] = useState<DispatchLoad | null>(null);
  const [details, setDetails] = useState<LoadRow | null>(null);
  const { pending, move, remove } = useLoadActions();

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return loads.filter((l) => {
      if (status && l.status !== status) return false;
      if (equip && l.equipmentType !== equip) return false;
      if (!needle) return true;
      const hay = [
        l.loadNumber, l.brokerLoadNumber, l.rateConNumber, l.customer.name, l.commodity, l.driver?.name, l.truck?.unitNumber,
        ...l.stops.flatMap((s) => [s.city, s.state, s.facilityName]),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(needle);
    });
  }, [loads, q, status, equip]);

  const exportCsv = () =>
    downloadCsv(
      `loads-${new Date().toISOString().slice(0, 10)}.csv`,
      ["Load #", "Customer", "Broker Ref", "Origin", "Destination", "Pickup", "Equipment", "Commodity", "Weight (lbs)", "Total Miles", "Loaded Miles", "Rate", "Rate/mi", "Driver", "Truck", "Status"],
      filtered.map((l) => [
        l.loadNumber, l.customer.name, l.brokerLoadNumber ?? "", cityState(originOf(l)), cityState(destinationOf(l)), fmtAppt(originOf(l)),
        EQUIPMENT_LABEL[l.equipmentType], l.commodity ?? "", l.weightLbs, l.totalMiles, l.loadedMiles, (l.rateCents / 100).toFixed(2),
        (l.rateCents / 100 / l.totalMiles).toFixed(2), l.driver?.name ?? "", l.truck ? `Unit ${l.truck.unitNumber}` : "", LOAD_STATUS_LABEL[l.status],
      ]),
    );

  return (
    <>
      <PageHeader
        title="Load Management & Freight Orders"
        meta={[`${loads.length} Total Registered Loads`, "Multi-Stop Tracking Enabled"]}
        actions={
          <>
            <Button variant="outline" className="h-11 gap-2 px-5 text-[15px]" onClick={exportCsv}>
              <Download className="size-4" /> Export CSV
            </Button>
            {perms.edit && (
              <Button className="h-11 gap-2 px-5 text-[15px]" onClick={() => setForm({ key: Date.now(), values: emptyLoadForm(customers[0]?.id) })}>
                <Plus className="size-4" /> + Create New Load
              </Button>
            )}
          </>
        }
      />

      <div className="mb-5 grid gap-3 md:grid-cols-[1fr_180px_180px]">
        <SearchInput placeholder="Search load #, broker load, city, state, or commodity…" value={q} onChange={(e) => setQ(e.target.value)} />
        <FilterSelect value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All Statuses</option>
          {STATUS_FILTERS.map((s) => (
            <option key={s} value={s}>{LOAD_STATUS_LABEL[s]}</option>
          ))}
        </FilterSelect>
        <FilterSelect value={equip} onChange={(e) => setEquip(e.target.value)}>
          <option value="">All Equipment</option>
          {(Object.keys(EQUIPMENT_LABEL) as EquipmentType[]).map((k) => (
            <option key={k} value={k}>{EQUIPMENT_LABEL[k]}</option>
          ))}
        </FilterSelect>
      </div>

      <TableCard>
        <table className="w-full min-w-[1150px]">
          <thead>
            <tr>
              <Th>Load #</Th>
              <Th>Broker &amp; Ref</Th>
              <Th>Origin &amp; Destination</Th>
              <Th>Equipment / Cargo</Th>
              <Th>Mileage</Th>
              <Th className="text-right">Gross Total</Th>
              <Th>Assignment</Th>
              <Th>Status</Th>
              <Th className="text-right">Actions</Th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={9} className="border-t border-slate-100 py-12 text-center text-sm text-slate-400">No loads match your filters.</td>
              </tr>
            )}
            {filtered.map((l) => {
              const primary = PRIMARY_ACTION[l.status];
              const canPrimary = primary && (primary.perm === "ar:edit" ? perms.ar : perms.status);
              const editable = perms.edit && ["AVAILABLE", "BOOKED", "AT_PICKUP", "IN_TRANSIT"].includes(l.status);
              const deletable = perms.edit && ["AVAILABLE", "BOOKED"].includes(l.status);
              return (
                <tr key={l.id} className="hover:bg-slate-50/60">
                  <Td>
                    <button onClick={() => setDetails(l)} className="font-mono font-bold whitespace-nowrap text-slate-900 hover:underline">
                      {l.loadNumber}
                    </button>
                  </Td>
                  <Td className="max-w-[170px]">
                    <p className="font-medium text-slate-900">{l.customer.name}</p>
                    {l.brokerLoadNumber && <p className="font-mono text-xs text-slate-500">#{l.brokerLoadNumber}</p>}
                  </Td>
                  <Td className="max-w-[220px]">
                    <p className="text-slate-900">
                      {cityState(originOf(l))} <span className="text-slate-400">→</span> {cityState(destinationOf(l))}
                    </p>
                    <p className="text-xs text-slate-500">
                      {l.stops.length} stops · Appt: {fmtAppt(originOf(l))}
                    </p>
                  </Td>
                  <Td className="max-w-[190px]">
                    <p className="text-slate-900">{EQUIPMENT_LABEL[l.equipmentType]}</p>
                    <p className="text-xs text-slate-500">
                      {formatNumber(l.weightLbs)} lbs{l.commodity ? ` · ${l.commodity}` : ""}
                    </p>
                  </Td>
                  <Td>
                    <p className="font-mono font-semibold whitespace-nowrap text-slate-900">{l.totalMiles} mi</p>
                    <p className="font-mono text-xs whitespace-nowrap text-slate-500">
                      {l.loadedMiles} loaded · {l.totalMiles - l.loadedMiles} dh
                    </p>
                  </Td>
                  <Td className="text-right">
                    <p className="font-mono font-bold text-slate-900">{formatMoney(l.rateCents)}</p>
                    <p className="font-mono text-xs text-slate-500">{formatPerMile(l.rateCents, l.totalMiles)}</p>
                  </Td>
                  <Td>
                    {l.driver ? (
                      <>
                        <p className="text-slate-900">Unit {l.truck?.unitNumber ?? "—"}</p>
                        <p className="text-xs text-slate-500">{l.driver.name}</p>
                      </>
                    ) : (
                      <span className="text-sm text-slate-400 italic">Unassigned</span>
                    )}
                  </Td>
                  <Td><LoadStatusText status={l.status} /></Td>
                  <Td>
                    <div className="flex items-center justify-end gap-2">
                      {l.status === "AVAILABLE" && perms.dispatch && (
                        <button
                          onClick={() => setDispatching(toDispatchLoad(l))}
                          className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-white hover:bg-slate-700"
                        >
                          Dispatch
                        </button>
                      )}
                      {primary && canPrimary && (
                        <button
                          disabled={pending}
                          onClick={() => move(l.id, primary.to, primary.to === "DELIVERED" ? `Mark ${l.loadNumber} delivered? A driver settlement will be created.` : undefined)}
                          className="rounded-md bg-emerald-50 px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                        >
                          {primary.label}
                        </button>
                      )}
                      {editable && (
                        <button onClick={() => setForm({ key: Date.now(), values: toFormValues(l), id: l.id, number: l.loadNumber })} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Edit load">
                          <Pencil className="size-4" />
                        </button>
                      )}
                      {deletable && (
                        <button disabled={pending} onClick={() => remove(l.id, l.loadNumber)} className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="Delete load">
                          <Trash2 className="size-4" />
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

      {form && (
        <LoadForm
          key={form.key}
          open
          onOpenChange={(o) => !o && setForm(null)}
          customers={customers}
          initial={form.values}
          loadId={form.id}
          loadNumber={form.number}
        />
      )}
      <DispatchDialog load={dispatching} resources={resources} open={!!dispatching} onOpenChange={(o) => !o && setDispatching(null)} />
      <LoadDetails load={details} open={!!details} onOpenChange={(o) => !o && setDetails(null)} />
    </>
  );
}
