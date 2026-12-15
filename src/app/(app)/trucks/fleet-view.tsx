"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Container, Loader2, Pencil, Plus, Truck } from "lucide-react";
import { PageHeader, TableCard, Td, Th } from "@/components/common/page-header";
import { Field, NativeSelect, SearchInput, TextInput } from "@/components/common/form";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import { useForm } from "@/components/common/use-form";
import { EQUIPMENT_FORM_LABEL, EQUIPMENT_LABEL, ExpiryText, TRUCK_STATUS_LABEL, TRUCK_STATUS_TEXT } from "@/components/common/status";
import { saveTrailer, saveTruck, type TrailerInput, type TruckInput } from "@/app/actions/fleet";
import { expiryStatus, fmtDay, toDateInput } from "@/lib/dates";
import { formatNumber } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { FleetData } from "./fleet-data";

type TruckRow = FleetData["trucks"][number];
type TrailerRow = FleetData["trailers"][number];

const OWNERSHIP = { OWNED: "Owned", FINANCED: "Financed", LEASED: "Leased" } as const;
const TRAILER_STATUS = { AVAILABLE: "Available", IN_USE: "In Use", MAINTENANCE: "Maintenance", INACTIVE: "Inactive" } as const;
const TRAILER_STATUS_TEXT = { AVAILABLE: "text-blue-600", IN_USE: "text-emerald-600", MAINTENANCE: "text-orange-600", INACTIVE: "text-slate-500" } as const;

export function FleetView({ tab, data, canEdit }: { tab: "trucks" | "trailers"; data: FleetData; canEdit: boolean }) {
  const [q, setQ] = useState("");
  const [truckForm, setTruckForm] = useState<{ key: number; id: string | null; values: TruckInput } | null>(null);
  const [trailerForm, setTrailerForm] = useState<{ key: number; id: string | null; values: TrailerInput } | null>(null);
  const n = q.trim().toLowerCase();

  const trucks = useMemo(
    () => data.trucks.filter((t) => !n || [t.unitNumber, t.make, t.model, t.vin, t.plate, t.driver?.name].filter(Boolean).join(" ").toLowerCase().includes(n)),
    [data.trucks, n],
  );
  const trailers = useMemo(
    () => data.trailers.filter((t) => !n || [t.unitNumber, t.make, t.vin, t.plate, EQUIPMENT_LABEL[t.type]].filter(Boolean).join(" ").toLowerCase().includes(n)),
    [data.trailers, n],
  );

  const openTruck = (t?: TruckRow) =>
    setTruckForm({
      key: Date.now(),
      id: t?.id ?? null,
      values: t
        ? {
            unitNumber: t.unitNumber, make: t.make, model: t.model, year: t.year ? String(t.year) : "", vin: t.vin, plate: t.plate ?? "",
            plateState: t.plateState ?? "", cabType: t.cabType, ownership: t.ownership, odometer: String(t.odometer), mpg: String(t.mpgTenths / 10),
            status: t.status, driverId: t.driver?.id ?? "", dispatcherId: t.dispatcherId ?? "",
            dotInspectionExpiry: toDateInput(t.dotInspectionExpiry), registrationExpiry: toDateInput(t.registrationExpiry),
          }
        : {
            unitNumber: "", make: "", model: "", year: "", vin: "", plate: "", plateState: "TX", cabType: "Sleeper", ownership: "OWNED",
            odometer: "0", mpg: "7.0", status: "AVAILABLE", driverId: "", dispatcherId: "", dotInspectionExpiry: "", registrationExpiry: "",
          },
    });

  const openTrailer = (t?: TrailerRow) =>
    setTrailerForm({
      key: Date.now(),
      id: t?.id ?? null,
      values: t
        ? {
            unitNumber: t.unitNumber, type: t.type, lengthFt: String(t.lengthFt), make: t.make ?? "", year: t.year ? String(t.year) : "",
            vin: t.vin ?? "", plate: t.plate ?? "", plateState: t.plateState ?? "", ownership: t.ownership, status: t.status,
            dotInspectionExpiry: toDateInput(t.dotInspectionExpiry), registrationExpiry: toDateInput(t.registrationExpiry),
          }
        : {
            unitNumber: "", type: "DRY_VAN", lengthFt: "53", make: "", year: "", vin: "", plate: "", plateState: "TX", ownership: "OWNED",
            status: "AVAILABLE", dotInspectionExpiry: "", registrationExpiry: "",
          },
    });

  return (
    <>
      <PageHeader
        title="Fleet Equipment Management"
        meta={[`${data.trucks.length} Power Units (Trucks)`, `${data.trailers.length} Trailers`, "FMCSA DOT Compliance Tracking"]}
        actions={
          <>
            <div className="flex h-11 items-center rounded-lg border border-slate-200 bg-slate-100 p-1">
              <Link href="/trucks" className={cn("flex h-full items-center gap-2 rounded-md px-4 text-[15px]", tab === "trucks" ? "bg-white font-medium text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900")}>
                <Truck className="size-4" /> Trucks ({data.trucks.length})
              </Link>
              <Link href="/trailers" className={cn("flex h-full items-center gap-2 rounded-md px-4 text-[15px]", tab === "trailers" ? "bg-white font-medium text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900")}>
                <Container className="size-4" /> Trailers ({data.trailers.length})
              </Link>
            </div>
            {canEdit && (
              <Button className="h-11 gap-2 px-5 text-[15px]" onClick={() => (tab === "trucks" ? openTruck() : openTrailer())}>
                <Plus className="size-4" /> {tab === "trucks" ? "+ Add Truck" : "+ Add Trailer"}
              </Button>
            )}
          </>
        }
      />

      <SearchInput className="mb-5 lg:max-w-[680px]" placeholder={tab === "trucks" ? "Search truck unit #, make, VIN…" : "Search trailer unit #, type, VIN…"} value={q} onChange={(e) => setQ(e.target.value)} />

      {tab === "trucks" ? (
        <TableCard>
          <table className="w-full min-w-[1100px]">
            <thead>
              <tr>
                <Th>Unit #</Th><Th>Make / Model / Year</Th><Th>VIN &amp; License Plate</Th><Th>Assigned Driver</Th>
                <Th>Odometer &amp; MPG</Th><Th>DOT Inspection Exp</Th><Th>Status</Th><Th className="text-right">Actions</Th>
              </tr>
            </thead>
            <tbody>
              {trucks.length === 0 && <EmptyRow cols={8} />}
              {trucks.map((t) => {
                const dot = expiryStatus(t.dotInspectionExpiry);
                return (
                  <tr key={t.id} className="hover:bg-slate-50/60">
                    <Td><p className="font-mono font-bold whitespace-nowrap text-slate-900">Unit {t.unitNumber}</p></Td>
                    <Td>
                      <p className="text-slate-900">{t.year} {t.make} {t.model}</p>
                      <p className="text-xs text-slate-500">{t.cabType} · {OWNERSHIP[t.ownership]}</p>
                    </Td>
                    <Td>
                      <p className="font-mono text-slate-900">{t.plate ?? "—"}{t.plateState ? ` (${t.plateState})` : ""}</p>
                      <p className="font-mono text-xs text-slate-400">{t.vin}</p>
                    </Td>
                    <Td>{t.driver ? <span className="text-slate-900">{t.driver.name}</span> : <span className="text-slate-400 italic">Unassigned</span>}</Td>
                    <Td>
                      <p className="font-mono font-semibold whitespace-nowrap text-slate-900">{formatNumber(t.odometer)} mi</p>
                      <p className="font-mono text-xs text-slate-500">{(t.mpgTenths / 10).toFixed(1)} MPG avg</p>
                    </Td>
                    <Td>
                      <p className="font-mono text-slate-900">{fmtDay(t.dotInspectionExpiry)}</p>
                      <ExpiryText tone={dot.tone}>{dot.label}</ExpiryText>
                    </Td>
                    <Td><span className={cn("text-sm font-semibold", TRUCK_STATUS_TEXT[t.status])}>{TRUCK_STATUS_LABEL[t.status]}</span></Td>
                    <Td className="text-right">
                      {canEdit && (
                        <button onClick={() => openTruck(t)} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label={`Edit unit ${t.unitNumber}`}>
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
      ) : (
        <TableCard>
          <table className="w-full min-w-[1000px]">
            <thead>
              <tr>
                <Th>Unit #</Th><Th>Type &amp; Length</Th><Th>Make / Year</Th><Th>VIN &amp; License Plate</Th>
                <Th>Current Load</Th><Th>DOT Inspection Exp</Th><Th>Status</Th><Th className="text-right">Actions</Th>
              </tr>
            </thead>
            <tbody>
              {trailers.length === 0 && <EmptyRow cols={8} />}
              {trailers.map((t) => {
                const dot = expiryStatus(t.dotInspectionExpiry);
                return (
                  <tr key={t.id} className="hover:bg-slate-50/60">
                    <Td><p className="font-mono font-bold whitespace-nowrap text-slate-900">{t.unitNumber}</p></Td>
                    <Td>
                      <p className="text-slate-900">{EQUIPMENT_LABEL[t.type]}</p>
                      <p className="text-xs text-slate-500">{t.lengthFt} ft · {OWNERSHIP[t.ownership]}</p>
                    </Td>
                    <Td className="text-slate-900">{[t.year, t.make].filter(Boolean).join(" ") || "—"}</Td>
                    <Td>
                      <p className="font-mono text-slate-900">{t.plate ?? "—"}{t.plateState ? ` (${t.plateState})` : ""}</p>
                      <p className="font-mono text-xs text-slate-400">{t.vin ?? "—"}</p>
                    </Td>
                    <Td className="font-mono">{t.loads[0]?.loadNumber ?? <span className="font-sans text-slate-400">—</span>}</Td>
                    <Td>
                      <p className="font-mono text-slate-900">{fmtDay(t.dotInspectionExpiry)}</p>
                      <ExpiryText tone={dot.tone}>{dot.label}</ExpiryText>
                    </Td>
                    <Td><span className={cn("text-sm font-semibold", TRAILER_STATUS_TEXT[t.status])}>{TRAILER_STATUS[t.status]}</span></Td>
                    <Td className="text-right">
                      {canEdit && (
                        <button onClick={() => openTrailer(t)} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label={`Edit trailer ${t.unitNumber}`}>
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
      )}

      {truckForm && <TruckForm key={truckForm.key} id={truckForm.id} initial={truckForm.values} data={data} onClose={() => setTruckForm(null)} />}
      {trailerForm && <TrailerForm key={trailerForm.key} id={trailerForm.id} initial={trailerForm.values} onClose={() => setTrailerForm(null)} />}
    </>
  );
}

function EmptyRow({ cols }: { cols: number }) {
  return (
    <tr>
      <td colSpan={cols} className="border-t border-slate-100 py-12 text-center text-sm text-slate-400">Nothing matches your search.</td>
    </tr>
  );
}

function FormFooter({ pending, onClose, onSave, label }: { pending: boolean; onClose: () => void; onSave: () => void; label: string }) {
  return (
    <>
      <Button variant="outline" className="h-10 px-5" onClick={onClose}>Cancel</Button>
      <Button className="h-10 px-5" disabled={pending} onClick={onSave}>
        {pending && <Loader2 className="animate-spin" />} {label}
      </Button>
    </>
  );
}

function TruckForm({ id, initial, data, onClose }: { id: string | null; initial: TruckInput; data: FleetData; onClose: () => void }) {
  const { bind, errors, pending, submit } = useForm(initial);
  const rolling = initial.status === "IN_TRANSIT";
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={id ? `Edit Truck — Unit ${initial.unitNumber}` : "Register New Truck (Tractor)"}
      size="lg"
      footer={<FormFooter pending={pending} onClose={onClose} onSave={() => submit((x) => saveTruck(id, x), onClose)} label="Save Truck Record" />}
    >
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Unit Number" required error={errors.unitNumber}><TextInput className="font-mono" {...bind("unitNumber")} placeholder="105" /></Field>
          <Field label="Make" required error={errors.make}><TextInput {...bind("make")} placeholder="Freightliner" /></Field>
          <Field label="Model" required error={errors.model}><TextInput {...bind("model")} placeholder="Cascadia" /></Field>
          <Field label="Year" error={errors.year}><TextInput inputMode="numeric" className="font-mono" {...bind("year")} placeholder="2024" /></Field>
          <Field label="VIN (17 characters)" required error={errors.vin}><TextInput className="font-mono uppercase" maxLength={17} {...bind("vin")} /></Field>
          <div className="grid grid-cols-[1fr_80px] gap-2">
            <Field label="License Plate & State" error={errors.plate}><TextInput className="font-mono" {...bind("plate")} placeholder="TX-R15069" /></Field>
            <Field label="&nbsp;" error={errors.plateState}><TextInput maxLength={2} className="uppercase" {...bind("plateState")} /></Field>
          </div>
          <Field label="Odometer Reading (mi)" error={errors.odometer}><TextInput inputMode="numeric" className="font-mono" {...bind("odometer")} /></Field>
          <Field label="Assigned Driver">
            <NativeSelect {...bind("driverId")}>
              <option value="">Unassigned</option>
              {data.drivers.map((d) => (
                <option key={d.id} value={d.id}>{d.name}{d.truckId && d.truckId !== id ? " (has another truck)" : ""}</option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Status" error={errors.status} hint={rolling ? "On a load — set by the dispatch pipeline." : undefined}>
            <NativeSelect {...bind("status")} disabled={rolling}>
              {rolling && <option value="IN_TRANSIT">In Transit</option>}
              <option value="AVAILABLE">Available</option>
              <option value="MAINTENANCE">Maintenance / In shop</option>
              <option value="INACTIVE">Inactive</option>
            </NativeSelect>
          </Field>
        </div>
        <div className="grid gap-4 border-t border-slate-200 pt-5 sm:grid-cols-3">
          <Field label="Cab Type">
            <NativeSelect {...bind("cabType")}>
              <option>Sleeper</option>
              <option>Day Cab</option>
            </NativeSelect>
          </Field>
          <Field label="Ownership">
            <NativeSelect {...bind("ownership")}>
              <option value="OWNED">Owned</option>
              <option value="FINANCED">Financed</option>
              <option value="LEASED">Leased</option>
            </NativeSelect>
          </Field>
          <Field label="Average MPG" error={errors.mpg}><TextInput inputMode="decimal" className="font-mono" {...bind("mpg")} /></Field>
          <Field label="Dispatcher">
            <NativeSelect {...bind("dispatcherId")}>
              <option value="">None</option>
              {data.dispatchers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </NativeSelect>
          </Field>
          <Field label="DOT Annual Inspection Expiration" error={errors.dotInspectionExpiry}><TextInput type="date" {...bind("dotInspectionExpiry")} /></Field>
          <Field label="Registration Expiration" error={errors.registrationExpiry}><TextInput type="date" {...bind("registrationExpiry")} /></Field>
        </div>
      </div>
    </Modal>
  );
}

function TrailerForm({ id, initial, onClose }: { id: string | null; initial: TrailerInput; onClose: () => void }) {
  const { bind, errors, pending, submit } = useForm(initial);
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={id ? `Edit Trailer — ${initial.unitNumber}` : "Register New Trailer"}
      size="lg"
      footer={<FormFooter pending={pending} onClose={onClose} onSave={() => submit((x) => saveTrailer(id, x), onClose)} label="Save Trailer Record" />}
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Unit Number" required error={errors.unitNumber}><TextInput className="font-mono" {...bind("unitNumber")} placeholder="T-205" /></Field>
        <Field label="Trailer Type" required>
          <NativeSelect {...bind("type")}>
            {Object.entries(EQUIPMENT_FORM_LABEL).filter(([k]) => k !== "POWER_ONLY").map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Length (ft)" error={errors.lengthFt}><TextInput inputMode="numeric" className="font-mono" {...bind("lengthFt")} /></Field>
        <Field label="Make" error={errors.make}><TextInput {...bind("make")} placeholder="Utility" /></Field>
        <Field label="Year" error={errors.year}><TextInput inputMode="numeric" className="font-mono" {...bind("year")} /></Field>
        <Field label="VIN" error={errors.vin}><TextInput className="font-mono uppercase" maxLength={17} {...bind("vin")} /></Field>
        <div className="grid grid-cols-[1fr_80px] gap-2">
          <Field label="License Plate & State" error={errors.plate}><TextInput className="font-mono" {...bind("plate")} /></Field>
          <Field label="&nbsp;"><TextInput maxLength={2} className="uppercase" {...bind("plateState")} /></Field>
        </div>
        <Field label="Ownership">
          <NativeSelect {...bind("ownership")}>
            <option value="OWNED">Owned</option>
            <option value="FINANCED">Financed</option>
            <option value="LEASED">Leased</option>
          </NativeSelect>
        </Field>
        <Field label="Status" error={errors.status}>
          <NativeSelect {...bind("status")}>
            <option value="AVAILABLE">Available</option>
            <option value="IN_USE">In Use</option>
            <option value="MAINTENANCE">Maintenance / In shop</option>
            <option value="INACTIVE">Inactive</option>
          </NativeSelect>
        </Field>
        <Field label="DOT Annual Inspection Expiration" error={errors.dotInspectionExpiry}><TextInput type="date" {...bind("dotInspectionExpiry")} /></Field>
        <Field label="Registration Expiration" error={errors.registrationExpiry}><TextInput type="date" {...bind("registrationExpiry")} /></Field>
      </div>
    </Modal>
  );
}
