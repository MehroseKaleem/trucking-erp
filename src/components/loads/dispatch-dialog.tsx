"use client";

import { CardTable } from "@/components/common/table-card";
import { useEffect, useMemo, useState, useTransition } from "react";
import { AlertTriangle, Ban, Loader2, MapPin, Ruler } from "lucide-react";
import { toast } from "sonner";
import { Modal } from "@/components/common/modal";
import { Field, NativeSelect } from "@/components/common/form";
import { Button } from "@/components/ui/button";
import { DriverStatusPill } from "@/components/common/status";
import { useHosEnabled, useLabel } from "@/components/common/lists-context";
import { checkDispatch, dispatchLoad, type DispatchCheck } from "@/app/actions/loads";
import { formatMoney, formatPerMile } from "@/lib/money";
import { driverGrossCents, marginCents, payTermsLabel, loadTotalCents } from "@/lib/pay";
import { fitWarnings, formatLength } from "@/lib/dimensions";
import { cn } from "@/lib/utils";
import type { DispatchResources } from "@/lib/queries";

export type DispatchLoad = {
  id: string;
  loadNumber: string;
  customerName: string;
  origin: string;
  destination: string;
  pickupLabel: string;
  equipmentType: string;
  totalMiles: number;
  loadedMiles: number;
  rateCents: number;
  extrasCents: number;
  weightLbs: number;
  cargoLengthIn: number | null;
  cargoWidthIn: number | null;
  cargoHeightIn: number | null;
  needsLiftgate: boolean;
};

type Truck = DispatchResources["trucks"][number];

/** The truck's inside size and equipment (no prices) — shown to dispatchers and drivers. */
export function TruckSizeCard({ truck, dark }: { truck: Truck; dark?: boolean }) {
  const label = useLabel();
  if (truck.truckType === "TRACTOR" && !truck.equipment.length) return null;
  const row = (k: string, v: string | null) => v && v !== "—" ? <div className="flex justify-between gap-3"><dt className={dark ? "text-slate-400" : "text-slate-500"}>{k}</dt><dd className="font-mono">{v}</dd></div> : null;
  return (
    <div className={cn("rounded-lg p-3 text-xs", dark ? "bg-white/5 text-white" : "border border-slate-200 bg-slate-50 text-slate-800")}>
      <p className="mb-2 flex items-center gap-1.5 font-semibold"><Ruler className="size-3.5" /> Unit {truck.unitNumber} · {label("TRUCK_TYPE", truck.truckType)}</p>
      <dl className="space-y-1">
        {truck.insideLengthIn != null && row("Inside (L × W × H)", `${formatLength(truck.insideLengthIn)} × ${formatLength(truck.insideWidthIn)} × ${formatLength(truck.insideHeightIn)}`)}
        {truck.rearDoorWidthIn != null && row("Back door (W × H)", `${formatLength(truck.rearDoorWidthIn)} × ${formatLength(truck.rearDoorHeightIn)}`)}
        {truck.sideDoorWidthIn != null && row("Side door (W × H)", `${formatLength(truck.sideDoorWidthIn)} × ${formatLength(truck.sideDoorHeightIn)}`)}
        {truck.deckHeightIn != null && row("Deck height", formatLength(truck.deckHeightIn))}
        {row("Liftgate", truck.liftgateCapacityLbs ? `${truck.liftgateCapacityLbs.toLocaleString()} lbs${truck.liftgateWidthIn ? ` · ${formatLength(truck.liftgateWidthIn)} × ${formatLength(truck.liftgateDepthIn)}` : ""}` : truck.truckType === "TRACTOR" ? null : "None")}
        {truck.maxPayloadLbs != null && row("Max payload", `${truck.maxPayloadLbs.toLocaleString()} lbs`)}
      </dl>
      {truck.equipment.length > 0 && (
        <p className={cn("mt-2", dark ? "text-slate-300" : "text-slate-600")}>
          Carries: {truck.equipment.map((e) => `${e.count > 1 ? `${e.count} ` : ""}${label("TRUCK_EQUIPMENT", e.item).toLowerCase()}`).join(", ")}
        </p>
      )}
    </div>
  );
}

export function DispatchDialog({
  load, resources, open, onOpenChange,
}: {
  load: DispatchLoad | null;
  resources: DispatchResources;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const [driverId, setDriverId] = useState<string>("");
  const [truckId, setTruckId] = useState<string>("");
  const [trailerId, setTrailerId] = useState<string>("");
  const [check, setCheck] = useState<DispatchCheck | null>(null);
  const [pending, start] = useTransition();
  const hosOn = useHosEnabled() && resources.hosEnabled;
  const label = useLabel();

  const driver = resources.drivers.find((d) => d.id === driverId) ?? null;
  const showPay = driver?.payMethod != null;
  const effectiveTruckId = truckId || driver?.truck?.id || "";
  const truck = resources.trucks.find((t) => t.id === effectiveTruckId) ?? null;

  const preview = useMemo(() => {
    if (!load || !driver || driver.payMethod == null || driver.payRate == null) return null;
    const gross = driverGrossCents({ payMethod: driver.payMethod, payRate: driver.payRate }, load);
    return { gross, margin: marginCents(loadTotalCents(load), gross) };
  }, [load, driver]);

  const fit = useMemo(() => (load && truck ? fitWarnings(truck.unitNumber, truck, load) : []), [load, truck]);

  // Server check: expired papers (warn or block, set by the Admin) and hours of service.
  useEffect(() => {
    setCheck(null);
    if (!load || !driverId) return;
    let live = true;
    checkDispatch({ loadId: load.id, driverId, truckId: truckId || undefined, trailerId: trailerId || undefined }).then((r) => live && r.ok && setCheck(r.data ?? null));
    return () => {
      live = false;
    };
  }, [load, driverId, truckId, trailerId]);

  const reset = () => {
    setDriverId("");
    setTruckId("");
    setTrailerId("");
    setCheck(null);
  };

  const pickDriver = (id: string) => {
    setDriverId(id);
    // The truck fills in from the driver's usual truck.
    const d = resources.drivers.find((x) => x.id === id);
    setTruckId(d?.truck?.id ?? "");
  };

  const blocked = check?.policy === "BLOCK" && check.papers.length > 0;

  const confirm = () => {
    if (!load || !driver) return;
    start(async () => {
      const res = await dispatchLoad({ loadId: load.id, driverId: driver.id, truckId: truckId || undefined, trailerId: trailerId || undefined });
      if (res.ok) {
        toast.success(res.message);
        reset();
        onOpenChange(false);
      } else toast.error(res.error);
    });
  };

  if (!load) return null;
  const availableTrailers = resources.trailers.filter((t) => t.status === "AVAILABLE" && (load.equipmentType !== "REEFER" || t.type === "REEFER"));
  const usableTrucks = resources.trucks.filter((t) => t.status === "AVAILABLE" || t.id === driver?.truck?.id);

  return (
    <Modal
      open={open}
      onOpenChange={(o) => {
        if (!o) reset();
        onOpenChange(o);
      }}
      title={`Dispatch ${load.loadNumber}`}
      description={`${load.customerName} · ${load.origin} → ${load.destination} · ${label("EQUIPMENT_TYPE", load.equipmentType)} · Pickup ${load.pickupLabel}`}
      size="xl"
      footer={
        <>
          <Button variant="outline" className="h-10 px-5" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button className="h-10 px-5" disabled={!driver || driver.status !== "AVAILABLE" || pending || blocked} onClick={confirm}>
            {pending && <Loader2 className="animate-spin" />} Confirm Dispatch
          </Button>
        </>
      }
    >
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0">
          <p className="mb-3 text-xs font-bold tracking-wider text-slate-600 uppercase">Select an available driver</p>
          <div className="overflow-hidden rounded-xl border border-slate-200">
            <CardTable>
              <table className="w-full min-w-[600px] text-sm">
                <thead>
                  <tr className="bg-slate-50 text-left text-xs font-bold tracking-wider text-slate-600 uppercase">
                    <th className="w-10 px-3 py-3" />
                    <th className="px-3 py-3">Driver</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3">Truck</th>
                    <th className="px-3 py-3">Location</th>
                    {hosOn && <th className="px-3 py-3 text-right">Hours left</th>}
                    {showPay && <th className="px-3 py-3 text-right">Pay rate</th>}
                  </tr>
                </thead>
                <tbody>
                  {resources.drivers.map((d) => {
                    const selectable = d.status === "AVAILABLE";
                    const selected = d.id === driverId;
                    return (
                      <tr
                        key={d.id}
                        onClick={() => selectable && pickDriver(d.id)}
                        className={cn("border-t border-slate-100", selectable ? "cursor-pointer hover:bg-slate-50" : "cursor-not-allowed opacity-50", selected && "bg-emerald-50 hover:bg-emerald-50")}
                      >
                        <td className="px-3 py-3">
                          <input type="radio" name="driver" checked={selected} disabled={!selectable} onChange={() => pickDriver(d.id)} className="size-4 accent-slate-900" />
                        </td>
                        <td className="px-3 py-3 font-semibold text-slate-900">{d.name}</td>
                        <td className="px-3 py-3"><DriverStatusPill status={d.status} /></td>
                        <td className="px-3 py-3">{d.truck ? `Unit ${d.truck.unitNumber}` : <span className="text-slate-400 italic">None</span>}</td>
                        <td className="px-3 py-3 text-slate-600">
                          <span className="inline-flex items-center gap-1"><MapPin className="size-3.5 text-slate-400" />{d.currentLocation ?? "—"}</span>
                        </td>
                        {hosOn && <td className="px-3 py-3 text-right font-mono">{d.hosHoursLeft.toFixed(1)} h</td>}
                        {showPay && <td className="px-3 py-3 text-right font-mono text-xs">{d.payMethod && d.payRate != null ? payTermsLabel({ payMethod: d.payMethod, payRate: d.payRate }).main : "—"}</td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </CardTable>
          </div>
          <p className="mt-2 text-xs text-slate-500">Only drivers with status Available can be dispatched.</p>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Field label="Power unit (truck)" hint="Fills in from the driver's usual truck">
              <NativeSelect value={truckId} onChange={(e) => setTruckId(e.target.value)} disabled={!driver}>
                <option value="">{driver?.truck ? `Unit ${driver.truck.unitNumber} (assigned)` : "Select truck"}</option>
                {usableTrucks.map((t) => (
                  <option key={t.id} value={t.id}>Unit {t.unitNumber} — {label("TRUCK_TYPE", t.truckType)} · {t.make} {t.model}</option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Trailer" hint={load.equipmentType === "REEFER" ? "Reefer trailers only" : undefined}>
              <NativeSelect value={trailerId} onChange={(e) => setTrailerId(e.target.value)} disabled={!driver}>
                <option value="">No trailer / power only</option>
                {availableTrailers.map((t) => (
                  <option key={t.id} value={t.id}>{t.unitNumber} — {label("TRAILER_TYPE", t.type)}</option>
                ))}
              </NativeSelect>
            </Field>
          </div>
          {truck && <div className="mt-4"><TruckSizeCard truck={truck} /></div>}
        </div>

        <aside className="h-fit rounded-xl bg-navy p-5 text-white">
          <p className="text-xs font-bold tracking-wider text-slate-400 uppercase">Dispatch preview</p>
          <dl className="mt-4 space-y-3 text-sm">
            <Row label="Customer rate" value={formatMoney(load.rateCents)} />
            {load.extrasCents > 0 && <Row label="Extra pay" value={formatMoney(load.extrasCents)} />}
            <Row label="Load total" value={formatMoney(loadTotalCents(load))} />
            <Row label="Rate per mile" value={formatPerMile(loadTotalCents(load), load.totalMiles)} />
            <Row label="Miles" value={`${load.totalMiles} total · ${load.loadedMiles} loaded`} />
            {(load.cargoHeightIn || load.cargoLengthIn || load.needsLiftgate) && (
              <Row label="Cargo" value={[load.cargoLengthIn && `L ${formatLength(load.cargoLengthIn)}`, load.cargoWidthIn && `W ${formatLength(load.cargoWidthIn)}`, load.cargoHeightIn && `H ${formatLength(load.cargoHeightIn)}`, load.needsLiftgate && "liftgate"].filter(Boolean).join(" · ")} />
            )}
            {showPay && (
              <>
                <div className="border-t border-white/10" />
                <Row label="Driver pay terms" value={driver?.payMethod && driver.payRate != null ? payTermsLabel({ payMethod: driver.payMethod, payRate: driver.payRate }).main : "—"} />
                <Row label="Driver pay" value={preview ? formatMoney(preview.gross) : "—"} />
              </>
            )}
          </dl>
          {showPay && (
            <div className="mt-4 rounded-lg bg-white/5 p-4">
              <p className="text-xs text-slate-400">Margin (load total − driver pay)</p>
              <p className={cn("mt-1 font-mono text-3xl font-bold", preview ? (preview.margin >= 0 ? "text-emerald-400" : "text-red-400") : "text-slate-500")}>
                {preview ? formatMoney(preview.margin) : "$0.00"}
              </p>
            </div>
          )}
          {fit.map((w) => <Warn key={w} title="Load does not fit." text={w} />)}
          {check?.papers.length ? (
            check.policy === "BLOCK" ? (
              <div className="mt-4 flex gap-2 rounded-lg border border-red-400/40 bg-red-500/15 p-3 text-xs text-red-100">
                <Ban className="size-4 shrink-0 text-red-300" />
                <span><b className="font-semibold">Can&apos;t dispatch — expired paper.</b> {check.papers.join("; ")}. Upload the new paper first.</span>
              </div>
            ) : (
              <Warn title="Expired paper." text={`${check.papers.join("; ")}. You can still dispatch.`} />
            )
          ) : null}
          {hosOn && check?.hos && <Warn title="Hours-of-service warning." text={`${check.hos} You can still dispatch.`} />}
          {showPay && (
            <p className="mt-4 text-[11px] leading-relaxed text-slate-500">
              The driver&apos;s pay rate is locked at dispatch. Fuel and other costs are company costs and never come out of driver pay.
            </p>
          )}
        </aside>
      </div>
    </Modal>
  );
}

function Warn({ title, text }: { title: string; text: string }) {
  return (
    <div className="mt-4 flex gap-2 rounded-lg border border-amber-400/30 bg-amber-400/10 p-3 text-xs text-amber-200">
      <AlertTriangle className="size-4 shrink-0 text-amber-400" />
      <span><b className="font-semibold">{title}</b> {text}</span>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-slate-400">{label}</dt>
      <dd className="text-right font-mono font-semibold">{value}</dd>
    </div>
  );
}
