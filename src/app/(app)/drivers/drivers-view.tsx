"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useHosEnabled } from "@/components/common/lists-context";
import { FileCheck2, FileWarning, Pencil, Plus } from "lucide-react";
import type { Driver, LoadStatus, TruckStatus } from "@prisma/client";
import { PageHeader, TableCard, Td, Th } from "@/components/common/page-header";
import { SearchInput } from "@/components/common/form";
import { Button } from "@/components/ui/button";
import { DriverStatusPill, ExpiryText, LOAD_STATUS_LABEL } from "@/components/common/status";
import { expiryStatus, fmtDay } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { payTermsLabel } from "@/lib/pay";
import { cn } from "@/lib/utils";
import { DriverForm, driverToForm, emptyDriverForm, type DriverFormValues } from "./driver-form";

export type DriverRow = Omit<Driver, "hosHoursLeft"> & {
  hosHoursLeft: number;
  truck: { id: string; unitNumber: string; make: string } | null;
  currentLoad: { loadNumber: string; status: LoadStatus } | null;
  netDueCents: number;
  netPaidCents: number;
  dqDone: number;
};
export type TruckOption = { id: string; unitNumber: string; make: string; status: TruckStatus };

const CLASS_TABS = [
  { v: "", label: "All Drivers" },
  { v: "C1099", label: "1099 Contractor" },
  { v: "W2", label: "Still marked W-2 (switch to 1099)" },
];

export function DriversView({ drivers, trucks, canEdit, showPay, dqCategories }: { drivers: DriverRow[]; trucks: TruckOption[]; canEdit: boolean; showPay: boolean; dqCategories: string[] }) {
  const [q, setQ] = useState("");
  const [cls, setCls] = useState("");
  const [form, setForm] = useState<{ key: number; id: string | null; values: DriverFormValues; onLoad: boolean } | null>(null);
  const hosOn = useHosEnabled();
  const sp = useSearchParams();
  const dqTotal = dqCategories.length;

  // Links from tasks and the watchlist open the exact driver.
  useEffect(() => {
    const id = sp.get("open");
    const d = id ? drivers.find((x) => x.id === id) : null;
    if (d) setForm({ key: Date.now(), id: d.id, values: driverToForm(d), onLoad: !!d.currentLoad });
  }, [sp, drivers]);

  const filtered = useMemo(() => {
    const n = q.trim().toLowerCase();
    return drivers.filter(
      (d) =>
        (!cls || d.taxClass === cls) &&
        (!n || [d.name, d.cdlNumber, d.phone, d.email, d.truck?.unitNumber].filter(Boolean).join(" ").toLowerCase().includes(n)),
    );
  }, [drivers, q, cls]);

  const active = drivers.filter((d) => d.active).length;

  return (
    <>
      <PageHeader
        title="Driver Roster & Qualifications"
        meta={[`${active} Total Commercial Drivers`, "CDL & Medical Certificate Compliance"]}
        actions={
          canEdit && (
            <Button className="h-11 gap-2 px-5 text-[15px]" onClick={() => setForm({ key: Date.now(), id: null, values: emptyDriverForm(), onLoad: false })}>
              <Plus className="size-4" /> + Add Driver
            </Button>
          )
        }
      />

      <div className="mb-5 flex flex-col gap-3 lg:flex-row">
        <SearchInput className="lg:max-w-[680px] lg:flex-1" placeholder="Search driver by name, CDL #, phone…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="flex h-11 w-fit max-w-full items-center overflow-x-auto rounded-lg border border-slate-200 bg-slate-100 p-1">
          {CLASS_TABS.map((t) => (
            <button
              key={t.v}
              onClick={() => setCls(t.v)}
              className={cn("h-full shrink-0 rounded-md px-4 text-[15px] whitespace-nowrap", cls === t.v ? "bg-white font-medium text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900")}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <TableCard>
        <table className={cn("w-full", showPay ? "min-w-[1280px]" : "min-w-[1080px]")}>
          <thead>
            <tr>
              <Th>Driver Name &amp; Class</Th>
              <Th>Status &amp; Location</Th>
              <Th>Contact &amp; Phone</Th>
              <Th>Assigned Truck</Th>
              <Th>CDL &amp; Expiration</Th>
              <Th>DOT Medical Card</Th>
              {showPay && <Th>Pay Formula</Th>}
              <Th>{showPay ? "Current Load / Net Pay" : "Current Load"}</Th>
              <Th>Onboarding</Th>
              <Th className="sticky right-0 text-right shadow-[-8px_0_8px_-8px_rgba(15,23,42,0.15)]">Actions</Th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={showPay ? 10 : 9} className="border-t border-slate-100 py-12 text-center text-sm text-slate-400">No drivers match your search.</td>
              </tr>
            )}
            {filtered.map((d) => {
              const cdl = expiryStatus(d.cdlExpiry);
              const med = expiryStatus(d.medicalExpiry);
              const pay = payTermsLabel(d);
              const dq = d.dqDone;
              return (
                <tr key={d.id} className={cn("hover:bg-slate-50/60", !d.active && "opacity-50")}>
                  <Td>
                    <p className="font-bold text-slate-900">{d.name}</p>
                    <p className="font-mono text-xs text-slate-500 uppercase">
                      {d.taxClass === "W2" ? "W2 — switch to 1099" : "1099"} · Safety: {d.safetyRating}
                      {d.employmentStatus !== "ACTIVE" ? ` · ${d.employmentStatus === "TERMINATED" ? "Terminated" : "Resigned"}` : !d.active && " · Inactive"}
                    </p>
                  </Td>
                  <Td>
                    <DriverStatusPill status={d.status} />
                    <p className="mt-1 text-xs text-slate-500">{d.currentLocation ?? "—"}</p>
                    {hosOn && <p className={cn("font-mono text-xs", d.hosHoursLeft < 3 ? "text-orange-600" : "text-slate-500")}>{d.hosHoursLeft.toFixed(1)} h HOS left</p>}
                  </Td>
                  <Td>
                    <p className="text-slate-900">{d.phone}</p>
                    <p className="text-xs text-slate-500">{d.email ?? "—"}</p>
                  </Td>
                  <Td>
                    {d.truck ? (
                      <p className="font-medium text-slate-900">
                        Unit {d.truck.unitNumber}
                        <br />({d.truck.make})
                      </p>
                    ) : (
                      <span className="text-slate-400 italic">Unassigned</span>
                    )}
                    {d.homeTerminal && <p className="text-xs text-slate-500">Home: {d.homeTerminal}</p>}
                  </Td>
                  <Td>
                    <p className="font-mono whitespace-nowrap text-slate-900">
                      {d.cdlNumber}
                      <br />({d.cdlState})
                    </p>
                    <ExpiryText tone={cdl.tone}>{cdl.label}</ExpiryText>
                  </Td>
                  <Td>
                    <p className="font-mono text-slate-900">{fmtDay(d.medicalExpiry)}</p>
                    <ExpiryText tone={med.tone}>{med.label}</ExpiryText>
                  </Td>
                  {showPay && (
                    <Td>
                      <p className="font-semibold text-slate-900">{pay.main}</p>
                      <p className="text-xs text-slate-500">{pay.sub}</p>
                    </Td>
                  )}
                  <Td>
                    {d.currentLoad ? (
                      <p className="font-mono text-sm font-semibold text-slate-900">
                        {d.currentLoad.loadNumber} <span className="font-sans text-xs font-normal text-slate-500">{LOAD_STATUS_LABEL[d.currentLoad.status]}</span>
                      </p>
                    ) : (
                      <p className="text-xs text-slate-400">No active load</p>
                    )}
                    {showPay && (
                      <p className="font-mono text-xs text-slate-600">
                        Due {formatMoney(d.netDueCents)} · Paid {formatMoney(d.netPaidCents)}
                      </p>
                    )}
                  </Td>
                  <Td>
                    <Link href={`/drivers?open=${d.id}`} scroll={false} className={cn("flex items-center gap-1.5 font-mono text-sm hover:underline", dq === dqTotal ? "text-slate-800" : "text-orange-600")} title="Open this driver's DQ file">
                      {dq === dqTotal ? <FileCheck2 className="size-4 text-emerald-600" /> : <FileWarning className="size-4" />} {dq}/{dqTotal} DQ papers
                    </Link>
                  </Td>
                  <Td className="sticky right-0 bg-white text-right shadow-[-8px_0_8px_-8px_rgba(15,23,42,0.15)]">
                    {(
                      <button
                        onClick={() => setForm({ key: Date.now(), id: d.id, values: driverToForm(d), onLoad: !!d.currentLoad })}
                        className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        aria-label={`Edit ${d.name}`}
                      >
                        <Pencil className="size-4" />
                      </button>
                    )}
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableCard>

      {form && (
        <DriverForm key={form.key} id={form.id} initial={form.values} onLoad={form.onLoad} trucks={trucks} drivers={drivers} canEdit={canEdit} showPay={showPay} dqCategories={dqCategories} onClose={() => setForm(null)} />
      )}
    </>
  );
}
