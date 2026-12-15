"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Container, Link2, Loader2, Pencil, Plus, Trash2, Truck, Users } from "lucide-react";
import { toast } from "sonner";
import { PageHeader, TableCard, Td, Th } from "@/components/common/page-header";
import { Field, NativeSelect, SearchInput, TextInput } from "@/components/common/form";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import { useForm } from "@/components/common/use-form";
import { ExpiryText, TRUCK_STATUS_LABEL, TRUCK_STATUS_TEXT } from "@/components/common/status";
import { ListLabel, useLabel, useOptions } from "@/components/common/lists-context";
import { PapersPanel } from "@/components/common/papers-panel";
import { OwnersEditor } from "@/components/common/owners-editor";
import { saveTrailer, saveTruck, type TrailerInput, type TruckInput } from "@/app/actions/fleet";
import { deletePair, savePair } from "@/app/actions/owners";
import { expiryStatus, fmtDay, toDateInput } from "@/lib/dates";
import { formatNumber } from "@/lib/money";
import { formatLength, lengthInput, parseLength } from "@/lib/dimensions";
import { cn } from "@/lib/utils";
import type { FleetData } from "./fleet-data";

type TruckRow = FleetData["trucks"][number];
type TrailerRow = FleetData["trailers"][number];

const OWNERSHIP = { OWNED: "Owned", FINANCED: "Financed", LEASED: "Leased" } as const;
const TRAILER_STATUS = { AVAILABLE: "Available", IN_USE: "In Use", MAINTENANCE: "Maintenance", INACTIVE: "Inactive" } as const;
const TRAILER_STATUS_TEXT = { AVAILABLE: "text-blue-600", IN_USE: "text-emerald-600", MAINTENANCE: "text-orange-600", INACTIVE: "text-slate-500" } as const;
const UNIT_PAPERS = ["Registration", "Annual Inspection", "Insurance", "IFTA", "Lease Agreement"];

export function FleetView({ tab, data, canEdit, canOwners }: { tab: "trucks" | "trailers"; data: FleetData; canEdit: boolean; canOwners: boolean }) {
  const [q, setQ] = useState("");
  const [truckForm, setTruckForm] = useState<{ key: number; id: string | null; values: TruckInput } | null>(null);
  const [trailerForm, setTrailerForm] = useState<{ key: number; id: string | null; values: TrailerInput } | null>(null);
  const [owners, setOwners] = useState<{ scope: "TRUCK" | "TRAILER"; id: string; name: string } | null>(null);
  const [pairs, setPairs] = useState(false);
  const label = useLabel();
  const sp = useSearchParams();
  const n = q.trim().toLowerCase();

  const trucks = useMemo(
    () => data.trucks.filter((t) => !n || [t.unitNumber, t.make, t.model, t.vin, t.plate, t.driver?.name, label("TRUCK_TYPE", t.truckType)].filter(Boolean).join(" ").toLowerCase().includes(n)),
    [data.trucks, n, label],
  );
  const trailers = useMemo(
    () => data.trailers.filter((t) => !n || [t.unitNumber, t.make, t.vin, t.plate, label("TRAILER_TYPE", t.type)].filter(Boolean).join(" ").toLowerCase().includes(n)),
    [data.trailers, n, label],
  );

  const openTruck = (t?: TruckRow) =>
    setTruckForm({
      key: Date.now(),
      id: t?.id ?? null,
      values: t
        ? {
            unitNumber: t.unitNumber, make: t.make, model: t.model, year: t.year ? String(t.year) : "", vin: t.vin, plate: t.plate ?? "",
            plateState: t.plateState ?? "", truckType: t.truckType, cabType: t.cabType === "—" ? "Sleeper" : t.cabType, ownership: t.ownership, odometer: String(t.odometer), mpg: String(t.mpgTenths / 10),
            status: t.status, driverId: t.driver?.id ?? "", dispatcherId: t.dispatcherId ?? "",
            dotInspectionExpiry: toDateInput(t.dotInspectionExpiry), registrationExpiry: toDateInput(t.registrationExpiry),
            insideLength: lengthInput(t.insideLengthIn), insideWidth: lengthInput(t.insideWidthIn), insideHeight: lengthInput(t.insideHeightIn),
            rearDoorWidth: lengthInput(t.rearDoorWidthIn), rearDoorHeight: lengthInput(t.rearDoorHeightIn), sideDoorWidth: lengthInput(t.sideDoorWidthIn), sideDoorHeight: lengthInput(t.sideDoorHeightIn),
            deckHeight: lengthInput(t.deckHeightIn), liftgateWidth: lengthInput(t.liftgateWidthIn), liftgateDepth: lengthInput(t.liftgateDepthIn),
            liftgateCapacityLbs: t.liftgateCapacityLbs ? String(t.liftgateCapacityLbs) : "", maxPayloadLbs: t.maxPayloadLbs ? String(t.maxPayloadLbs) : "",
            equipment: t.equipment.map((e) => ({ item: e.item, count: e.count })),
          }
        : {
            unitNumber: "", make: "", model: "", year: "", vin: "", plate: "", plateState: "TX", truckType: "TRACTOR", cabType: "Sleeper", ownership: "OWNED",
            odometer: "0", mpg: "7.0", status: "AVAILABLE", driverId: "", dispatcherId: "", dotInspectionExpiry: "", registrationExpiry: "",
            insideLength: "", insideWidth: "", insideHeight: "", rearDoorWidth: "", rearDoorHeight: "", sideDoorWidth: "", sideDoorHeight: "",
            deckHeight: "", liftgateWidth: "", liftgateDepth: "", liftgateCapacityLbs: "", maxPayloadLbs: "", equipment: [],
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
            reeferMake: t.reeferMake ?? "", reeferModel: t.reeferModel ?? "", reeferSerial: t.reeferSerial ?? "",
            reeferEngineHours: t.reeferEngineHours != null ? String(t.reeferEngineHours) : "", reeferServiceEveryHours: t.reeferServiceEveryHours != null ? String(t.reeferServiceEveryHours) : "",
            reeferLastServiceHours: t.reeferLastServiceHours != null ? String(t.reeferLastServiceHours) : "",
          }
        : {
            unitNumber: "", type: "DRY_VAN", lengthFt: "53", make: "", year: "", vin: "", plate: "", plateState: "TX", ownership: "OWNED",
            status: "AVAILABLE", dotInspectionExpiry: "", registrationExpiry: "", reeferMake: "", reeferModel: "", reeferSerial: "",
            reeferEngineHours: "", reeferServiceEveryHours: "", reeferLastServiceHours: "",
          },
    });

  // Links from tasks open the exact truck / trailer.
  useEffect(() => {
    const id = sp.get("open");
    if (!id) return;
    const t = data.trucks.find((x) => x.id === id);
    if (t && tab === "trucks") openTruck(t);
    const r = data.trailers.find((x) => x.id === id);
    if (r && tab === "trailers") openTrailer(r);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sp]);

  const ownerNames = (scope: "TRUCK" | "TRAILER", id: string) => {
    const list = data.shares.filter((s) => s.scope === scope && (scope === "TRUCK" ? s.truckId === id : s.trailerId === id) && !s.category);
    return list.length ? list.map((s) => `${data.owners.find((o) => o.id === s.ownerId)?.name ?? "?"} ${s.bps / 100}%`).join(", ") : null;
  };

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
            {tab === "trucks" && (
              <Button variant="outline" className="h-11 gap-2 px-4" onClick={() => setPairs(true)}><Link2 className="size-4" /> Truck pairs ({data.pairs.length})</Button>
            )}
            {canEdit && (
              <Button className="h-11 gap-2 px-5 text-[15px]" onClick={() => (tab === "trucks" ? openTruck() : openTrailer())}>
                <Plus className="size-4" /> {tab === "trucks" ? "+ Add Truck" : "+ Add Trailer"}
              </Button>
            )}
          </>
        }
      />

      <SearchInput className="mb-5 lg:max-w-[680px]" placeholder={tab === "trucks" ? "Search truck unit #, type, make, VIN…" : "Search trailer unit #, type, VIN…"} value={q} onChange={(e) => setQ(e.target.value)} />

      {tab === "trucks" ? (
        <TableCard>
          <table className="w-full min-w-[1200px]">
            <thead>
              <tr>
                <Th>Unit #</Th><Th>Type / Make / Model</Th><Th>Inside size &amp; equipment</Th><Th>VIN &amp; Plate</Th><Th>Assigned Driver</Th>
                <Th>Odometer &amp; MPG</Th><Th>DOT Inspection Exp</Th><Th>Status</Th><Th className="text-right">Actions</Th>
              </tr>
            </thead>
            <tbody>
              {trucks.length === 0 && <EmptyRow cols={9} />}
              {trucks.map((t) => {
                const dot = expiryStatus(t.dotInspectionExpiry);
                const miss = data.missing[t.id] ?? [];
                const own = ownerNames("TRUCK", t.id);
                return (
                  <tr key={t.id} className="hover:bg-slate-50/60">
                    <Td>
                      <p className="font-mono font-bold whitespace-nowrap text-slate-900">Unit {t.unitNumber}</p>
                      {own && <p className="text-xs text-slate-500">{own}</p>}
                    </Td>
                    <Td>
                      <p className="text-slate-900">{t.year} {t.make} {t.model}</p>
                      <p className="text-xs text-slate-500"><ListLabel kind="TRUCK_TYPE" code={t.truckType} />{t.truckType === "TRACTOR" ? ` · ${t.cabType}` : ""} · {OWNERSHIP[t.ownership]}</p>
                    </Td>
                    <Td className="max-w-[260px] text-xs text-slate-600">
                      {t.truckType !== "TRACTOR" ? (
                        <>
                          <p className="font-mono text-slate-900">{formatLength(t.insideLengthIn)} × {formatLength(t.insideWidthIn)} × {formatLength(t.insideHeightIn)}</p>
                          {t.rearDoorWidthIn != null && <p>Door {formatLength(t.rearDoorWidthIn)} × {formatLength(t.rearDoorHeightIn)}</p>}
                          <p>{t.liftgateCapacityLbs ? `Liftgate ${formatNumber(t.liftgateCapacityLbs)} lbs` : "No liftgate"}</p>
                        </>
                      ) : <span className="text-slate-400">—</span>}
                      {t.equipment.length > 0 && <p>{t.equipment.map((e) => `${e.count} ${label("TRUCK_EQUIPMENT", e.item).toLowerCase()}`).join(", ")}</p>}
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
                      {miss.length > 0 && <p className="mt-1 text-xs text-orange-600" title={miss.join(", ")}>Missing {miss.length} paper{miss.length > 1 ? "s" : ""}</p>}
                    </Td>
                    <Td><span className={cn("text-sm font-semibold", TRUCK_STATUS_TEXT[t.status])}>{TRUCK_STATUS_LABEL[t.status]}</span></Td>
                    <Td className="text-right">
                      <div className="flex justify-end gap-1">
                        {canOwners && (
                          <button onClick={() => setOwners({ scope: "TRUCK", id: t.id, name: `Unit ${t.unitNumber}` })} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" title="Owners">
                            <Users className="size-4" />
                          </button>
                        )}
                        <button onClick={() => openTruck(t)} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label={`Open unit ${t.unitNumber}`}>
                          <Pencil className="size-4" />
                        </button>
                      </div>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableCard>
      ) : (
        <TableCard>
          <table className="w-full min-w-[1050px]">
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
                const miss = data.missing[t.id] ?? [];
                const own = ownerNames("TRAILER", t.id);
                return (
                  <tr key={t.id} className="hover:bg-slate-50/60">
                    <Td>
                      <p className="font-mono font-bold whitespace-nowrap text-slate-900">{t.unitNumber}</p>
                      {own && <p className="text-xs text-slate-500">{own}</p>}
                    </Td>
                    <Td>
                      <p className="text-slate-900"><ListLabel kind="TRAILER_TYPE" code={t.type} /></p>
                      <p className="text-xs text-slate-500">{t.lengthFt} ft · {OWNERSHIP[t.ownership]}</p>
                      {t.type === "REEFER" && (t.reeferMake || t.reeferEngineHours != null) && (
                        <p className="text-xs text-slate-500">Reefer: {[t.reeferMake, t.reeferModel].filter(Boolean).join(" ")}{t.reeferEngineHours != null ? ` · ${formatNumber(t.reeferEngineHours)} hrs` : ""}</p>
                      )}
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
                      {miss.length > 0 && <p className="mt-1 text-xs text-orange-600" title={miss.join(", ")}>Missing {miss.length} paper{miss.length > 1 ? "s" : ""}</p>}
                    </Td>
                    <Td><span className={cn("text-sm font-semibold", TRAILER_STATUS_TEXT[t.status])}>{TRAILER_STATUS[t.status]}</span></Td>
                    <Td className="text-right">
                      <div className="flex justify-end gap-1">
                        {canOwners && (
                          <button onClick={() => setOwners({ scope: "TRAILER", id: t.id, name: t.unitNumber })} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" title="Owners">
                            <Users className="size-4" />
                          </button>
                        )}
                        <button onClick={() => openTrailer(t)} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label={`Open trailer ${t.unitNumber}`}>
                          <Pencil className="size-4" />
                        </button>
                      </div>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableCard>
      )}

      {truckForm && <TruckForm key={truckForm.key} id={truckForm.id} initial={truckForm.values} data={data} canEdit={canEdit} onClose={() => setTruckForm(null)} />}
      {trailerForm && <TrailerForm key={trailerForm.key} id={trailerForm.id} initial={trailerForm.values} missing={trailerForm.id ? data.missing[trailerForm.id] ?? [] : []} canEdit={canEdit} onClose={() => setTrailerForm(null)} />}
      {owners && (
        <Modal open onOpenChange={(o) => !o && setOwners(null)} title={`Owners — ${owners.name}`} description="Who owns this unit, by percentage. Optional." size="md">
          <OwnersEditor
            scope={owners.scope}
            unitId={owners.id}
            owners={data.owners}
            canEdit={canOwners}
            current={data.shares.filter((s) => s.scope === owners.scope && (owners.scope === "TRUCK" ? s.truckId === owners.id : s.trailerId === owners.id))}
            onSaved={() => setOwners(null)}
          />
        </Modal>
      )}
      {pairs && <PairsDialog data={data} canEdit={canEdit} onClose={() => setPairs(false)} />}
    </>
  );
}

function PairsDialog({ data, canEdit, onClose }: { data: FleetData; canEdit: boolean; onClose: () => void }) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [pending, start] = useTransition();
  const paired = new Set(data.pairs.flatMap((p) => [p.truckAId, p.truckBId]));
  const free = data.trucks.filter((t) => !paired.has(t.id));
  const run = (p: Promise<{ ok: boolean; message?: string; error?: string }>) => start(async () => { const r = await p; if (r.ok) toast.success(r.message); else toast.error(r.error); });
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="Truck pairs" description="The fuel and expense reports show totals by pair first, then each truck. Trucks not in a pair go under “Other trucks”." size="md">
      <ul className="mb-4 divide-y divide-slate-100 rounded-lg border border-slate-200">
        {data.pairs.length === 0 && <li className="p-3 text-sm text-slate-400">No pairs yet.</li>}
        {data.pairs.map((p) => (
          <li key={p.id} className="flex items-center justify-between p-3 text-sm">
            <span className="font-mono font-semibold">#{p.truckA.unitNumber} / #{p.truckB.unitNumber}</span>
            {canEdit && <button disabled={pending} onClick={() => run(deletePair(p.id))} className="text-slate-400 hover:text-red-600" aria-label="Remove pair"><Trash2 className="size-4" /></button>}
          </li>
        ))}
      </ul>
      {canEdit && (
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Truck" className="w-40"><NativeSelect value={a} onChange={(e) => setA(e.target.value)}><option value="">Pick…</option>{free.map((t) => <option key={t.id} value={t.id}>#{t.unitNumber}</option>)}</NativeSelect></Field>
          <Field label="Paired with" className="w-40"><NativeSelect value={b} onChange={(e) => setB(e.target.value)}><option value="">Pick…</option>{free.filter((t) => t.id !== a).map((t) => <option key={t.id} value={t.id}>#{t.unitNumber}</option>)}</NativeSelect></Field>
          <Button disabled={pending || !a || !b} onClick={() => run(savePair(a, b).then((r) => { if (r.ok) { setA(""); setB(""); } return r; }))}>Add pair</Button>
        </div>
      )}
    </Modal>
  );
}

function EmptyRow({ cols }: { cols: number }) {
  return (
    <tr>
      <td colSpan={cols} className="border-t border-slate-100 py-12 text-center text-sm text-slate-400">Nothing matches your search.</td>
    </tr>
  );
}

function FormFooter({ pending, onClose, onSave, label, canEdit }: { pending: boolean; onClose: () => void; onSave: () => void; label: string; canEdit: boolean }) {
  return (
    <>
      <Button variant="outline" className="h-10 px-5" onClick={onClose}>{canEdit ? "Cancel" : "Close"}</Button>
      {canEdit && (
        <Button className="h-10 px-5" disabled={pending} onClick={onSave}>
          {pending && <Loader2 className="animate-spin" />} {label}
        </Button>
      )}
    </>
  );
}

/** A size box that accepts 26 ft 2 in, 26.17 ft or 314 in and shows it back as 26’ 2”. */
function SizeField({ label, value, onChange, error }: { label: string; value: string; onChange: (v: string) => void; error?: string }) {
  const parsed = parseLength(value);
  return (
    <Field label={label} error={error} hint={value ? (Number.isFinite(parsed) && parsed != null ? `= ${formatLength(parsed)}` : "Not understood") : "ft & in"}>
      <TextInput value={value} onChange={(e) => onChange(e.target.value)} placeholder="8 ft 6 in" />
    </Field>
  );
}

function TruckForm({ id, initial, data, canEdit, onClose }: { id: string | null; initial: TruckInput; data: FleetData; canEdit: boolean; onClose: () => void }) {
  const { values, set, bind, errors, pending, submit } = useForm(initial);
  const types = useOptions("TRUCK_TYPE", initial.truckType);
  const equipOptions = useOptions("TRUCK_EQUIPMENT");
  const rolling = initial.status === "IN_TRANSIT";
  const box = values.truckType !== "TRACTOR";
  const equipment = values.equipment ?? [];
  const countOf = (item: string) => Number(equipment.find((e) => e.item === item)?.count ?? 0);
  const setCount = (item: string, count: number) =>
    set("equipment", [...equipment.filter((e) => e.item !== item), ...(count > 0 ? [{ item, count }] : [])]);
  const size = (k: keyof TruckInput, label: string) => (
    <SizeField label={label} value={String(values[k] ?? "")} onChange={(v) => set(k, v as never)} error={errors[k as string]} />
  );

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={id ? `${canEdit ? "Edit" : ""} Truck — Unit ${initial.unitNumber}` : "Register New Truck"}
      size="xl"
      footer={<FormFooter canEdit={canEdit} pending={pending} onClose={onClose} onSave={() => submit((x) => saveTruck(id, x), onClose)} label="Save Truck Record" />}
    >
      <fieldset disabled={!canEdit} className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-4">
          <Field label="Truck type" required error={errors.truckType}>
            <NativeSelect {...bind("truckType")}>
              {types.map((t) => <option key={t.code} value={t.code}>{t.label}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Unit Number" required error={errors.unitNumber}><TextInput className="font-mono" {...bind("unitNumber")} placeholder="572" /></Field>
          <Field label="Make" required error={errors.make}><TextInput {...bind("make")} placeholder="Isuzu" /></Field>
          <Field label="Model" required error={errors.model}><TextInput {...bind("model")} placeholder="NPR-HD" /></Field>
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
            <NativeSelect {...bind("status")} disabled={rolling || !canEdit}>
              {rolling && <option value="IN_TRANSIT">In Transit</option>}
              <option value="AVAILABLE">Available</option>
              <option value="MAINTENANCE">Maintenance / In shop</option>
              <option value="INACTIVE">Inactive</option>
            </NativeSelect>
          </Field>
          {!box && (
            <Field label="Cab Type">
              <NativeSelect {...bind("cabType")}>
                <option>Sleeper</option>
                <option>Day Cab</option>
              </NativeSelect>
            </Field>
          )}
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

        {box && (
          <div className="rounded-xl border border-slate-200 p-4">
            <p className="mb-1 text-xs font-bold tracking-wider text-slate-600 uppercase">Inside measurements (this truck only)</p>
            <p className="mb-3 text-xs text-slate-500">Type it any way: 26 ft 2 in, 26.17 ft or 314 in. Every screen shows it as feet and inches.</p>
            <div className="grid gap-4 sm:grid-cols-4">
              {size("insideLength", "Inside length")}
              {size("insideWidth", "Inside width")}
              {size("insideHeight", "Inside height")}
              {size("deckHeight", "Deck height from ground")}
              {size("rearDoorWidth", "Back door width")}
              {size("rearDoorHeight", "Back door height")}
              {size("sideDoorWidth", "Side door width (if any)")}
              {size("sideDoorHeight", "Side door height (if any)")}
              {size("liftgateWidth", "Liftgate width")}
              {size("liftgateDepth", "Liftgate depth")}
              <Field label="Liftgate capacity (lbs)" error={errors.liftgateCapacityLbs}><TextInput inputMode="numeric" className="font-mono" {...bind("liftgateCapacityLbs")} placeholder="3000" /></Field>
              <Field label="Max payload (lbs)" error={errors.maxPayloadLbs}><TextInput inputMode="numeric" className="font-mono" {...bind("maxPayloadLbs")} placeholder="10000" /></Field>
            </div>
          </div>
        )}

        <div className="rounded-xl border border-slate-200 p-4">
          <p className="mb-1 text-xs font-bold tracking-wider text-slate-600 uppercase">Equipment carried inside</p>
          <p className="mb-3 text-xs text-slate-500">Tick what this truck carries and how many. The office can add items in Settings → Lists.</p>
          <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {equipOptions.map((o) => {
              const c = countOf(o.code);
              return (
                <div key={o.code} className="flex items-center gap-3 text-sm">
                  <input type="checkbox" checked={c > 0} onChange={(e) => setCount(o.code, e.target.checked ? Math.max(1, c) : 0)} className="size-4 accent-slate-900" />
                  <span className="flex-1 text-slate-800">{o.label}</span>
                  <TextInput type="number" min={0} className="h-8 w-20 font-mono" value={c || ""} onChange={(e) => setCount(o.code, Math.max(0, Number(e.target.value) || 0))} aria-label={`${o.label} count`} />
                </div>
              );
            })}
          </div>
        </div>
      </fieldset>
      {id && (
        <div className="mt-5">
          <PapersPanel entityType="Truck" entityId={id} title={`Papers for Unit ${initial.unitNumber}`} suggest={UNIT_PAPERS.filter((p) => p !== "Lease Agreement" || initial.ownership === "LEASED")} />
          {(data.missing[id] ?? []).length > 0 && <p className="mt-2 text-xs text-orange-700">Required papers missing: {data.missing[id].join(", ")}</p>}
        </div>
      )}
    </Modal>
  );
}

function TrailerForm({ id, initial, missing, canEdit, onClose }: { id: string | null; initial: TrailerInput; missing: string[]; canEdit: boolean; onClose: () => void }) {
  const { values, bind, errors, pending, submit } = useForm(initial);
  const types = useOptions("TRAILER_TYPE", initial.type);
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={id ? `Trailer — ${initial.unitNumber}` : "Register New Trailer"}
      size="lg"
      footer={<FormFooter canEdit={canEdit} pending={pending} onClose={onClose} onSave={() => submit((x) => saveTrailer(id, x), onClose)} label="Save Trailer Record" />}
    >
      <fieldset disabled={!canEdit} className="grid gap-4 sm:grid-cols-3">
        <Field label="Unit Number" required error={errors.unitNumber}><TextInput className="font-mono" {...bind("unitNumber")} placeholder="T-205" /></Field>
        <Field label="Trailer Type" required error={errors.type}>
          <NativeSelect {...bind("type")}>
            {types.map((t) => <option key={t.code} value={t.code}>{t.label}</option>)}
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
        {values.type === "REEFER" && (
          <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-4 sm:col-span-3">
            <p className="mb-3 text-xs font-bold tracking-wider text-sky-800 uppercase">Reefer (cooling) unit</p>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Make" error={errors.reeferMake}><TextInput {...bind("reeferMake")} placeholder="Thermo King" /></Field>
              <Field label="Model" error={errors.reeferModel}><TextInput {...bind("reeferModel")} placeholder="Precedent S-600" /></Field>
              <Field label="Serial number" error={errors.reeferSerial}><TextInput className="font-mono" {...bind("reeferSerial")} /></Field>
              <Field label="Engine hours now" error={errors.reeferEngineHours}><TextInput inputMode="numeric" className="font-mono" {...bind("reeferEngineHours")} /></Field>
              <Field label="Service every (hours)" hint="A task is made 100 hours before" error={errors.reeferServiceEveryHours}><TextInput inputMode="numeric" className="font-mono" {...bind("reeferServiceEveryHours")} placeholder="1500" /></Field>
              <Field label="Engine hours at last service" error={errors.reeferLastServiceHours}><TextInput inputMode="numeric" className="font-mono" {...bind("reeferLastServiceHours")} /></Field>
            </div>
          </div>
        )}
      </fieldset>
      {id && (
        <div className="mt-5">
          <PapersPanel entityType="Trailer" entityId={id} title={`Papers for ${initial.unitNumber}`} suggest={["Registration", "Annual Inspection", "Insurance", ...(initial.ownership === "LEASED" ? ["Lease Agreement"] : [])]} />
          {missing.length > 0 && <p className="mt-2 text-xs text-orange-700">Required papers missing: {missing.join(", ")}</p>}
        </div>
      )}
    </Modal>
  );
}
