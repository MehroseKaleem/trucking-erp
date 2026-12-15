"use client";

import { CardTable } from "@/components/common/table-card";
import { useMemo, useState, useTransition } from "react";
import { AlertTriangle, Loader2, MapPin } from "lucide-react";
import { toast } from "sonner";
import { Modal } from "@/components/common/modal";
import { Field, NativeSelect } from "@/components/common/form";
import { Button } from "@/components/ui/button";
import { DriverStatusPill, EQUIPMENT_LABEL } from "@/components/common/status";
import { dispatchLoad } from "@/app/actions/loads";
import { formatMoney, formatPerMile } from "@/lib/money";
import { driverGrossCents, driverNetCents, hosWarning, marginCents, payTermsLabel } from "@/lib/pay";
import { cn } from "@/lib/utils";
import type { DispatchResources } from "@/lib/queries";
import type { EquipmentType } from "@prisma/client";

export type DispatchLoad = {
  id: string;
  loadNumber: string;
  customerName: string;
  origin: string;
  destination: string;
  pickupLabel: string;
  equipmentType: EquipmentType;
  totalMiles: number;
  loadedMiles: number;
  rateCents: number;
  fuelAdvanceCents: number;
};

export function DispatchDialog({
  load,
  resources,
  open,
  onOpenChange,
}: {
  load: DispatchLoad | null;
  resources: DispatchResources;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const [driverId, setDriverId] = useState<string>("");
  const [truckId, setTruckId] = useState<string>("");
  const [trailerId, setTrailerId] = useState<string>("");
  const [pending, start] = useTransition();

  const driver = resources.drivers.find((d) => d.id === driverId) ?? null;

  const preview = useMemo(() => {
    if (!load || !driver) return null;
    const gross = driverGrossCents(driver, load);
    return {
      gross,
      net: driverNetCents(gross, load.fuelAdvanceCents),
      margin: marginCents(load.rateCents, gross),
      warning: hosWarning(driver.hosHoursLeft, load.totalMiles, resources.hos),
    };
  }, [load, driver, resources.hos]);

  const reset = () => {
    setDriverId("");
    setTruckId("");
    setTrailerId("");
  };

  const pickDriver = (id: string) => {
    setDriverId(id);
    const d = resources.drivers.find((x) => x.id === id);
    setTruckId(d?.truck?.id ?? "");
  };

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
      description={`${load.customerName} · ${load.origin} → ${load.destination} · ${EQUIPMENT_LABEL[load.equipmentType]} · Pickup ${load.pickupLabel}`}
      size="xl"
      footer={
        <>
          <Button variant="outline" className="h-10 px-5" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button className="h-10 px-5" disabled={!driver || driver.status !== "AVAILABLE" || pending} onClick={confirm}>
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
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="bg-slate-50 text-left text-xs font-bold tracking-wider text-slate-600 uppercase">
                    <th className="w-10 px-3 py-3" />
                    <th className="px-3 py-3">Driver</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3">Truck</th>
                    <th className="px-3 py-3">Location</th>
                    <th className="px-3 py-3 text-right">Hours left</th>
                    <th className="px-3 py-3 text-right">Pay rate</th>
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
                        className={cn(
                          "border-t border-slate-100",
                          selectable ? "cursor-pointer hover:bg-slate-50" : "cursor-not-allowed opacity-50",
                          selected && "bg-emerald-50 hover:bg-emerald-50",
                        )}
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
                        <td className="px-3 py-3 text-right font-mono">{d.hosHoursLeft.toFixed(1)} h</td>
                        <td className="px-3 py-3 text-right font-mono text-xs">{payTermsLabel(d).main}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </CardTable>
          </div>
          <p className="mt-2 text-xs text-slate-500">Only drivers with status Available can be dispatched.</p>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Field label="Power unit (truck)" hint="Defaults to the driver's assigned truck">
              <NativeSelect value={truckId} onChange={(e) => setTruckId(e.target.value)} disabled={!driver}>
                <option value="">{driver?.truck ? `Unit ${driver.truck.unitNumber} (assigned)` : "Select truck"}</option>
                {usableTrucks.map((t) => (
                  <option key={t.id} value={t.id}>Unit {t.unitNumber} — {t.make} {t.model}</option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Trailer" hint={load.equipmentType === "REEFER" ? "Reefer trailers only" : undefined}>
              <NativeSelect value={trailerId} onChange={(e) => setTrailerId(e.target.value)} disabled={!driver}>
                <option value="">No trailer / power only</option>
                {availableTrailers.map((t) => (
                  <option key={t.id} value={t.id}>{t.unitNumber} — {EQUIPMENT_LABEL[t.type]}</option>
                ))}
              </NativeSelect>
            </Field>
          </div>
        </div>

        <aside className="h-fit rounded-xl bg-navy p-5 text-white">
          <p className="text-xs font-bold tracking-wider text-slate-400 uppercase">Dispatch preview</p>
          <dl className="mt-4 space-y-3 text-sm">
            <Row label="Customer rate" value={formatMoney(load.rateCents)} />
            <Row label="Rate per mile" value={formatPerMile(load.rateCents, load.totalMiles)} />
            <Row label="Miles" value={`${load.totalMiles} total · ${load.loadedMiles} loaded`} />
            <div className="border-t border-white/10" />
            <Row label="Driver pay terms" value={driver ? payTermsLabel(driver).main : "—"} />
            <Row label="Driver gross pay" value={preview ? formatMoney(preview.gross) : "—"} />
            {load.fuelAdvanceCents > 0 && <Row label="Fuel advance" value={`-${formatMoney(load.fuelAdvanceCents)}`} />}
            {load.fuelAdvanceCents > 0 && <Row label="Driver net pay" value={preview ? formatMoney(preview.net) : "—"} />}
          </dl>
          <div className="mt-4 rounded-lg bg-white/5 p-4">
            <p className="text-xs text-slate-400">Margin (rate − driver gross)</p>
            <p className={cn("mt-1 font-mono text-3xl font-bold", preview ? (preview.margin >= 0 ? "text-emerald-400" : "text-red-400") : "text-slate-500")}>
              {preview ? formatMoney(preview.margin) : "$0.00"}
            </p>
            {preview && load.rateCents > 0 && (
              <p className="mt-1 text-xs text-slate-400">{((preview.margin / load.rateCents) * 100).toFixed(1)}% of revenue</p>
            )}
          </div>
          {preview?.warning && (
            <div className="mt-4 flex gap-2 rounded-lg border border-amber-400/30 bg-amber-400/10 p-3 text-xs text-amber-200">
              <AlertTriangle className="size-4 shrink-0 text-amber-400" />
              <span>
                <b className="font-semibold">Hours-of-service warning.</b> {preview.warning} You can still dispatch.
              </span>
            </div>
          )}
          <p className="mt-4 text-[11px] leading-relaxed text-slate-500">
            The driver&apos;s pay rate is locked at dispatch. Later rate changes won&apos;t change this load&apos;s settlement.
          </p>
        </aside>
      </div>
    </Modal>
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
