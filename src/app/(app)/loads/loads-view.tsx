"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Archive, ArchiveRestore, Download, Pencil, Plus, Trash2 } from "lucide-react";
import type { LoadStatus } from "@prisma/client";
import { toast } from "sonner";
import { ListLabel, useLabel, useOptions } from "@/components/common/lists-context";
import { setHolding } from "@/app/actions/loads";
import { PageHeader, TableCard, Td, Th } from "@/components/common/page-header";
import { FilterSelect, SearchInput } from "@/components/common/form";
import { Button } from "@/components/ui/button";
import { LOAD_STATUS_LABEL, LoadStatusText } from "@/components/common/status";
import { DispatchDialog, type DispatchLoad } from "@/components/loads/dispatch-dialog";
import { LoadForm, emptyLoadForm, type LoadFormValues } from "@/components/loads/load-form";
import { LoadDetails } from "@/components/loads/load-details";
import { PRIMARY_ACTION, useLoadActions } from "@/components/loads/use-load-actions";
import { cityState, destinationOf, downloadCsv, originOf, toDispatchLoad, toFormValues } from "@/components/loads/load-utils";
import { fmtAppt } from "@/lib/dates";
import { formatMoney, formatNumber, formatPerMile } from "@/lib/money";
import { cn } from "@/lib/utils";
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
  const [list, setList] = useState<"all" | "unassigned" | "missing" | "holding">("all");
  const label = useLabel();
  const equipOptions = useOptions("EQUIPMENT_TYPE");
  const sp = useSearchParams();
  const [form, setForm] = useState<{ key: number; values: LoadFormValues; id?: string; number?: string } | null>(null);
  const [dispatching, setDispatching] = useState<DispatchLoad | null>(null);
  const [details, setDetails] = useState<LoadRow | null>(null);
  const { pending, move, remove } = useLoadActions();

  // Links from tasks / checks open the exact load.
  useEffect(() => {
    const id = sp.get("open");
    const l = id ? loads.find((x) => x.id === id) : null;
    if (l) setDetails(l);
  }, [sp, loads]);

  const missingInfo = (l: LoadRow) => {
    const out: string[] = [];
    if (!destinationOf(l)?.appointmentAt) out.push("delivery date");
    if (!l.brokerLoadNumber && !l.rateConNumber) out.push("broker reference #");
    if (l.status !== "AVAILABLE" && !l.truck) out.push("truck");
    return out;
  };
  const counts = {
    unassigned: loads.filter((l) => !l.driver && !l.holding && l.status === "AVAILABLE").length,
    missing: loads.filter((l) => l.status !== "PAID" && missingInfo(l).length > 0).length,
    holding: loads.filter((l) => l.holding).length,
  };

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return loads.filter((l) => {
      if (list === "unassigned" && (l.driver || l.holding || l.status !== "AVAILABLE")) return false;
      if (list === "missing" && (l.status === "PAID" || missingInfo(l).length === 0)) return false;
      if (list === "holding" && !l.holding) return false;
      if (list === "all" && l.holding) return false;
      if (status && l.status !== status) return false;
      if (equip && l.equipmentType !== equip) return false;
      if (!needle) return true;
      const hay = [
        l.loadNumber, ...l.oldLoadNumbers, l.brokerLoadNumber, l.rateConNumber, l.customer.name, l.commodity, l.driver?.name, l.truck?.unitNumber,
        ...l.stops.flatMap((s) => [s.city, s.state, s.facilityName]),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(needle);
    });
  }, [loads, q, status, equip, list]);

  const hold = (l: LoadRow, on: boolean) =>
    setHolding(l.id, on).then((r) => (r.ok ? toast.success(r.message) : toast.error(r.error)));

  const exportCsv = () =>
    downloadCsv(
      `loads-${new Date().toISOString().slice(0, 10)}.csv`,
      ["Load #", "Customer", "Broker Ref", "Origin", "Destination", "Pickup", "Equipment", "Commodity", "Weight (lbs)", "Total Miles", "Loaded Miles", "Load total", "Rate/mi", "Driver", "Truck", "Status"],
      filtered.map((l) => [
        l.loadNumber, l.customer.name, l.brokerLoadNumber ?? "", cityState(originOf(l)), cityState(destinationOf(l)), fmtAppt(originOf(l)),
        label("EQUIPMENT_TYPE", l.equipmentType), l.commodity ?? "", l.weightLbs, l.totalMiles, l.loadedMiles, ((l.rateCents + l.extrasCents) / 100).toFixed(2),
        ((l.rateCents + l.extrasCents) / 100 / l.totalMiles).toFixed(2), l.driver?.name ?? "", l.truck ? `Unit ${l.truck.unitNumber}` : "", LOAD_STATUS_LABEL[l.status],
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

      <div className="mb-4 flex h-11 w-fit max-w-full items-center overflow-x-auto rounded-lg border border-slate-200 bg-slate-100 p-1">
        {([["all", "All loads", null], ["unassigned", "Unassigned", counts.unassigned], ["missing", "Missing information", counts.missing], ["holding", "Holding area", counts.holding]] as const).map(([k, t, n]) => (
          <button key={k} onClick={() => setList(k)} className={cn("h-full shrink-0 rounded-md px-4 text-sm whitespace-nowrap", list === k ? "bg-white font-medium text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900")}>
            {t}{n != null && n > 0 ? ` (${n})` : ""}
          </button>
        ))}
      </div>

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
          {equipOptions.map((o) => (
            <option key={o.code} value={o.code}>{o.label}</option>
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
                    {l.oldLoadNumbers.length > 0 && <p className="font-mono text-[11px] text-slate-400">was {l.oldLoadNumbers.join(", ")}</p>}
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
                    {missingInfo(l).length > 0 && l.status !== "PAID" && <p className="text-xs text-sky-700">Missing: {missingInfo(l).join(", ")}</p>}
                  </Td>
                  <Td className="max-w-[190px]">
                    <p className="text-slate-900"><ListLabel kind="EQUIPMENT_TYPE" code={l.equipmentType} /></p>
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
                    <p className="font-mono font-bold text-slate-900">{formatMoney(l.rateCents + l.extrasCents)}</p>
                    <p className="font-mono text-xs text-slate-500">{l.extrasCents ? `incl. ${formatMoney(l.extrasCents)} extra · ` : ""}{formatPerMile(l.rateCents + l.extrasCents, l.totalMiles)}</p>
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
                      {perms.edit && (l.status === "AVAILABLE" || l.status === "BOOKED") && (
                        <button disabled={pending} onClick={() => hold(l, !l.holding)} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" title={l.holding ? "Put back on the board" : "Move to holding area"}>
                          {l.holding ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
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
