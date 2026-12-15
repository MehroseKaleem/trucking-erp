"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { CirclePlus, FileUp, Loader2, ScanText, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Modal } from "@/components/common/modal";
import { Field, NativeSelect, TextArea, TextInput } from "@/components/common/form";
import { Button } from "@/components/ui/button";
import { useOptions } from "@/components/common/lists-context";
import { askDuplicate } from "@/components/common/duplicate-host";
import { PapersPanel } from "@/components/common/papers-panel";
import { useDocViewer } from "@/components/common/doc-viewer";
import { createLoad, updateLoad, type LoadInput } from "@/app/actions/loads";
import { uploadRateCon, readRateCon } from "@/app/actions/rate-con";
import { CHARGE_TYPES } from "@/lib/catalog";
import { dollarsToCents, formatMoney, formatPerMile } from "@/lib/money";
import { formatLength, parseLength } from "@/lib/dimensions";
import type { CustomerOption } from "@/lib/queries";

type StopForm = NonNullable<LoadInput["stops"]>[number];
type ChargeForm = { type: keyof typeof CHARGE_TYPES; amount: string; note?: string };

export type LoadFormValues = Omit<LoadInput, "weightLbs" | "totalMiles" | "loadedMiles" | "charges" | "duplicateReason"> & {
  weightLbs: string;
  totalMiles: string;
  loadedMiles: string;
  charges: ChargeForm[];
};

const blankStop = (type: "PICKUP" | "DELIVERY"): StopForm => ({
  type, facilityName: "", address: "", city: "", state: "TX", zip: "", appointmentDate: "", appointmentTime: "", contactName: "", contactPhone: "",
});

export function emptyLoadForm(customerId = ""): LoadFormValues {
  return {
    customerId, brokerLoadNumber: "", rateConNumber: "", rateConAmount: "", equipmentType: "DRY_VAN", commodity: "", weightLbs: "", temperature: "",
    cargoLength: "", cargoWidth: "", cargoHeight: "", needsLiftgate: false,
    totalMiles: "", loadedMiles: "", rate: "", charges: [], notes: "",
    stops: [blankStop("PICKUP"), blankStop("DELIVERY")],
  };
}

const BOX = new Set(["BOX_TRUCK", "STRAIGHT_TRUCK"]);

export function LoadForm({
  open, onOpenChange, customers, initial, loadId, loadNumber,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  customers: CustomerOption[];
  initial: LoadFormValues;
  loadId?: string;
  loadNumber?: string;
}) {
  const DRAFT = "terp.loadDraft";
  const [v, setV] = useState<LoadFormValues>(() => {
    // New loads are autosaved as a draft in this browser until booked.
    if (loadId) return initial;
    try {
      const d = localStorage.getItem(DRAFT);
      return d ? { ...initial, ...JSON.parse(d) } : initial;
    } catch {
      return initial;
    }
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const [rateCon, setRateCon] = useState<File | null>(null);
  const [useRcNumber, setUseRcNumber] = useState(false);
  const [reading, setReading] = useState(false);
  const [localUrl, setLocalUrl] = useState<string | null>(null);
  const [showPaper, setShowPaper] = useState(true);
  const editing = Boolean(loadId);
  const equipment = useOptions("EQUIPMENT_TYPE", initial.equipmentType);
  const viewer = useDocViewer();

  const set = <K extends keyof LoadFormValues>(k: K, val: LoadFormValues[K]) => setV((p) => ({ ...p, [k]: val }));
  const setStop = (i: number, k: keyof StopForm, val: string) =>
    setV((p) => ({ ...p, stops: p.stops.map((s, j) => (j === i ? { ...s, [k]: val } : s)) }));
  const addStop = () => setV((p) => ({ ...p, stops: [...p.stops, blankStop("DELIVERY")] }));
  const removeStop = (i: number) => setV((p) => ({ ...p, stops: p.stops.filter((_, j) => j !== i) }));
  const setCharge = (i: number, k: keyof ChargeForm, val: string) => setV((p) => ({ ...p, charges: p.charges.map((c, j) => (j === i ? { ...c, [k]: val } : c)) }));

  // Show the chosen rate con beside the form before it is saved.
  useEffect(() => {
    if (!rateCon) return setLocalUrl(null);
    const url = URL.createObjectURL(rateCon);
    setLocalUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [rateCon]);
  useEffect(() => () => viewer.close(), [viewer]);
  useEffect(() => {
    if (loadId) return;
    const t = setTimeout(() => { try { localStorage.setItem(DRAFT, JSON.stringify(v)); } catch {} }, 500);
    return () => clearTimeout(t);
  }, [v, loadId]);

  const total = Number(v.totalMiles) || 0;
  const loaded = Number(v.loadedMiles) || 0;
  const rateCents = dollarsToCents(v.rate || "0") || 0;
  const extras = v.charges.reduce((s, c) => s + (dollarsToCents(c.amount || "0") || 0), 0);
  const rcCents = v.rateConAmount ? dollarsToCents(v.rateConAmount) : null;
  const sizes = useMemo(() => ({ l: parseLength(v.cargoLength), w: parseLength(v.cargoWidth), h: parseLength(v.cargoHeight) }), [v.cargoLength, v.cargoWidth, v.cargoHeight]);
  const noDelivery = !v.stops[v.stops.length - 1]?.appointmentDate;

  /** Read the load number, cities, dates and pay from the rate con to fill the form (the office checks it). */
  const readIt = async () => {
    if (!rateCon) return;
    setReading(true);
    try {
      const fd = new FormData();
      fd.set("file", rateCon);
      const res = await readRateCon(fd);
      if (!res.ok || !res.data) return toast.error(res.ok ? "Nothing could be read from this file." : res.error);
      const r = res.data;
      setV((p) => ({
        ...p,
        rateConNumber: p.rateConNumber || r.loadNumber || "",
        brokerLoadNumber: p.brokerLoadNumber || r.loadNumber || "",
        rate: p.rate || r.rate || "",
        rateConAmount: p.rateConAmount || r.rate || "",
        weightLbs: p.weightLbs || r.weight || "",
        customerId: p.customerId || customers.find((c) => r.brokerName && c.name.toLowerCase().includes(r.brokerName.toLowerCase().split(" ")[0]))?.id || "",
        stops: p.stops.map((s, i) => {
          const src = i === 0 ? r.pickup : i === p.stops.length - 1 ? r.delivery : null;
          if (!src) return s;
          return { ...s, city: s.city || src.city || "", state: s.state && s.state !== "TX" ? s.state : src.state || s.state, appointmentDate: s.appointmentDate || src.date || "" };
        }),
      }));
      toast.success(`Read from the rate con: ${r.found.join(", ") || "nothing"}. Please check every field.`);
    } finally {
      setReading(false);
    }
  };

  const submit = () => {
    start(async () => {
      const payload = (reason?: string): LoadInput => ({
        ...v,
        weightLbs: v.weightLbs as unknown as number,
        totalMiles: v.totalMiles as unknown as number,
        loadedMiles: v.loadedMiles as unknown as number,
        duplicateReason: reason,
      });
      const run = (reason?: string) => (editing ? updateLoad(loadId!, payload(reason)) : createLoad(payload(reason)));
      let res = await run();
      if (!res.ok && res.duplicate) {
        const reason = await askDuplicate(res.duplicate);
        if (!reason) return;
        res = await run(reason);
      }
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {});
        toast.error(res.error);
        return;
      }
      const id = loadId ?? (res.data as { id: string } | undefined)?.id;
      if (rateCon && id) {
        const fd = new FormData();
        fd.set("file", rateCon);
        fd.set("loadId", id);
        if (v.rateConNumber) fd.set("rateConNumber", v.rateConNumber);
        if (useRcNumber) fd.set("useNumber", "1");
        let up = await uploadRateCon(fd);
        if (!up.ok && up.duplicate) {
          const reason = await askDuplicate(up.duplicate);
          if (reason) {
            fd.set("duplicateReason", reason);
            up = await uploadRateCon(fd);
          }
        }
        if (!up.ok) toast.error(`Load saved, but the rate con was not uploaded: ${up.error}`);
      }
      toast.success(res.message);
      setErrors({});
      if (!loadId) try { localStorage.removeItem(DRAFT); } catch {}
      onOpenChange(false);
    });
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={editing ? `Edit Load ${loadNumber}` : "Book New Freight Load"}
      description="Multi-stop route, equipment, rate confirmation and extra pay"
      size="xl"
      footer={
        <>
          {!editing && <span className="mr-auto self-center text-xs text-slate-500">Draft saved automatically</span>}
          {!editing && <Button variant="ghost" className="h-10 px-3" onClick={() => { try { localStorage.removeItem(DRAFT); } catch {} setV(initial); }}>Clear draft</Button>}
          <Button variant="outline" className="h-10 px-5" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button className="h-10 px-5" onClick={submit} disabled={pending}>
            {pending && <Loader2 className="animate-spin" />} {editing ? "Save Changes" : "Book Load"}
          </Button>
        </>
      }
    >
      <div className={localUrl && showPaper ? "grid gap-6 lg:grid-cols-2" : ""}>
      {localUrl && showPaper && (
        <div className="order-first lg:order-last">
          <div className="sticky top-0 h-[45dvh] overflow-hidden rounded-xl border border-slate-200 bg-slate-100 lg:h-[calc(100dvh-14rem)]">
            {rateCon?.type.startsWith("image/") ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={localUrl} alt="Rate confirmation" className="h-full w-full object-contain" />
            ) : (
              <iframe src={localUrl} title="Rate confirmation" className="h-full w-full" />
            )}
          </div>
        </div>
      )}
      <div className="min-w-0 space-y-6">
        {/* Rate con: upload and open beside the form */}
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <FileUp className="size-5 text-slate-500" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900">Rate confirmation</p>
              <p className="text-xs text-slate-500">Upload the broker&apos;s rate con. It opens beside this form so you can type from it, or let the app read it.</p>
            </div>
            <input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(e) => setRateCon(e.target.files?.[0] ?? null)} className="max-w-[240px] text-sm" />
            {rateCon && localUrl && (
              <Button size="sm" variant="outline" onClick={() => setShowPaper((x) => !x)}>{showPaper ? "Hide paper" : "Show beside form"}</Button>
            )}
            {rateCon && rateCon.type === "application/pdf" && (
              <Button size="sm" variant="outline" className="gap-1.5" disabled={reading} onClick={readIt}>
                {reading ? <Loader2 className="size-3.5 animate-spin" /> : <ScanText className="size-3.5" />} Read rate con
              </Button>
            )}
          </div>
          {rateCon && v.rateConNumber && (
            <label className="mt-3 flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={useRcNumber} onChange={(e) => setUseRcNumber(e.target.checked)} className="size-4 accent-slate-900" />
              Use the rate con number <b className="font-mono">{v.rateConNumber}</b> as this load&apos;s number (the old number is kept so old statements still match)
            </label>
          )}
          {editing && <div className="mt-3"><PapersPanel compact entityType="Load" entityId={loadId!} title="Papers on this load (rate con, BOL, POD, temperature record)" defaultCategory="Rate Confirmation" /></div>}
        </div>

        <div className="grid gap-4 sm:grid-cols-4">
          <Field label="Broker / Shipper" required error={errors.customerId} className="sm:col-span-2">
            <NativeSelect value={v.customerId} onChange={(e) => set("customerId", e.target.value)} aria-invalid={!!errors.customerId}>
              <option value="">Select customer…</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>{c.name}{c.mcNumber ? ` (MC #${c.mcNumber})` : ""}</option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Broker Load # / Reference" error={errors.brokerLoadNumber}>
            <TextInput value={v.brokerLoadNumber} onChange={(e) => set("brokerLoadNumber", e.target.value)} placeholder="BL-81058" />
          </Field>
          <Field label="Rate Confirmation #" error={errors.rateConNumber}>
            <TextInput value={v.rateConNumber} onChange={(e) => set("rateConNumber", e.target.value)} placeholder="RC-9841" />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Equipment Type" required error={errors.equipmentType}>
            <NativeSelect value={v.equipmentType} onChange={(e) => set("equipmentType", e.target.value)}>
              {equipment.map((o) => <option key={o.code} value={o.code}>{o.label}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Commodity" error={errors.commodity}>
            <TextInput value={v.commodity} onChange={(e) => set("commodity", e.target.value)} placeholder="Consumer Goods" />
          </Field>
          <Field label="Weight (lbs)" required error={errors.weightLbs}>
            <TextInput inputMode="numeric" className="font-mono" value={v.weightLbs} onChange={(e) => set("weightLbs", e.target.value)} placeholder="38000" aria-invalid={!!errors.weightLbs} />
          </Field>
          <Field label="Set temperature (if Reefer)">
            <TextInput value={v.temperature} onChange={(e) => set("temperature", e.target.value)} placeholder="-10 F Continuous" disabled={v.equipmentType !== "REEFER"} />
          </Field>
        </div>

        <div className="rounded-xl border border-slate-200 p-4">
          <p className="mb-3 text-xs font-bold tracking-wider text-slate-600 uppercase">
            Cargo size {BOX.has(v.equipmentType) ? "(checked against the truck's inside size)" : "(optional)"}
          </p>
          <div className="grid gap-4 sm:grid-cols-4">
            <Field label="Length" hint={sizes.l ? formatLength(sizes.l) : "e.g. 20 ft 6 in, 20.5 ft, 246 in"} error={errors.cargoLength}>
              <TextInput value={v.cargoLength} onChange={(e) => set("cargoLength", e.target.value)} />
            </Field>
            <Field label="Width" hint={sizes.w ? formatLength(sizes.w) : undefined} error={errors.cargoWidth}>
              <TextInput value={v.cargoWidth} onChange={(e) => set("cargoWidth", e.target.value)} />
            </Field>
            <Field label="Height" hint={sizes.h ? formatLength(sizes.h) : undefined} error={errors.cargoHeight}>
              <TextInput value={v.cargoHeight} onChange={(e) => set("cargoHeight", e.target.value)} />
            </Field>
            <label className="mt-7 flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={!!v.needsLiftgate} onChange={(e) => set("needsLiftgate", e.target.checked)} className="size-4 accent-slate-900" />
              Needs a liftgate
            </label>
          </div>
        </div>

        <div className="border-t border-slate-200 pt-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold tracking-wider text-slate-800 uppercase">Route Stops &amp; Appointments ({v.stops.length} stops)</h3>
            <button type="button" onClick={addStop} className="flex shrink-0 items-center gap-1.5 text-sm font-semibold whitespace-nowrap text-slate-800 hover:text-slate-600">
              <CirclePlus className="size-4" /> Add Drop/Stop
            </button>
          </div>
          {errors.stops && <p className="mb-3 text-sm text-red-600">{errors.stops}</p>}
          {noDelivery && <p className="mb-3 rounded-md bg-sky-50 px-3 py-2 text-xs text-sky-800">Reminder: the delivery date is not set yet. You can save now and add it later.</p>}
          <div className="space-y-4">
            {v.stops.map((s, i) => (
              <div key={i} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-sm font-bold text-slate-900">Stop #{i + 1}: {s.type === "PICKUP" ? "PICKUP" : "DELIVERY"}</p>
                  {v.stops.length > 2 && (
                    <button type="button" onClick={() => removeStop(i)} className="text-slate-400 hover:text-red-600" aria-label="Remove stop"><Trash2 className="size-4" /></button>
                  )}
                </div>
                <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
                  <Field label="Type">
                    <NativeSelect value={s.type} onChange={(e) => setStop(i, "type", e.target.value)}>
                      <option value="PICKUP">Pickup</option>
                      <option value="DELIVERY">Delivery</option>
                    </NativeSelect>
                  </Field>
                  <Field label="Facility Name" error={errors[`stops.${i}.facilityName`]}>
                    <TextInput className="bg-white" value={s.facilityName} onChange={(e) => setStop(i, "facilityName", e.target.value)} placeholder={s.type === "PICKUP" ? "Shipper Facility" : "Receiver Facility"} />
                  </Field>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_180px_80px_110px]">
                  <Field label="Street Address"><TextInput className="bg-white" value={s.address} onChange={(e) => setStop(i, "address", e.target.value)} placeholder="100 Industrial Blvd" /></Field>
                  <Field label="City" error={errors[`stops.${i}.city`]}><TextInput className="bg-white" value={s.city} onChange={(e) => setStop(i, "city", e.target.value)} placeholder="Fort Worth" /></Field>
                  <Field label="State" error={errors[`stops.${i}.state`]}><TextInput className="bg-white uppercase" maxLength={2} value={s.state} onChange={(e) => setStop(i, "state", e.target.value)} /></Field>
                  <Field label="ZIP"><TextInput className="bg-white" value={s.zip} onChange={(e) => setStop(i, "zip", e.target.value)} /></Field>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <Field label="Appointment Date" required={i === 0} hint={i === 0 ? undefined : "Optional — can be added later"} error={errors[`stops.${i}.appointmentDate`]}>
                    <TextInput className="bg-white" type="date" value={s.appointmentDate} onChange={(e) => setStop(i, "appointmentDate", e.target.value)} />
                  </Field>
                  <Field label="Appointment Time" hint="Optional" error={errors[`stops.${i}.appointmentTime`]}>
                    <TextInput className="bg-white" type="time" value={s.appointmentTime} onChange={(e) => setStop(i, "appointmentTime", e.target.value)} />
                  </Field>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <Field label="Contact Name"><TextInput className="bg-white" value={s.contactName} onChange={(e) => setStop(i, "contactName", e.target.value)} /></Field>
                  <Field label="Contact Phone"><TextInput className="bg-white" value={s.contactPhone} onChange={(e) => setStop(i, "contactPhone", e.target.value)} placeholder="(214) 555-0100" /></Field>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="border-t border-slate-200 pt-5">
          <h3 className="mb-3 text-sm font-bold tracking-wider text-slate-800 uppercase">Rate, Extra Pay &amp; Mileage</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Line Haul Rate ($)" required error={errors.rate}>
              <TextInput inputMode="decimal" className="font-mono" value={v.rate} onChange={(e) => set("rate", e.target.value)} placeholder="2250.00" aria-invalid={!!errors.rate} />
            </Field>
            <Field label="Amount on the rate con ($)" hint="Checked against the load total" error={errors.rateConAmount}>
              <TextInput inputMode="decimal" className="font-mono" value={v.rateConAmount} onChange={(e) => set("rateConAmount", e.target.value)} placeholder="2250.00" />
            </Field>
            <Field label="Total Miles" required error={errors.totalMiles}>
              <TextInput inputMode="numeric" className="font-mono" value={v.totalMiles} onChange={(e) => set("totalMiles", e.target.value)} placeholder="735" aria-invalid={!!errors.totalMiles} />
            </Field>
            <Field label="Loaded Miles" required error={errors.loadedMiles}>
              <TextInput inputMode="numeric" className="font-mono" value={v.loadedMiles} onChange={(e) => set("loadedMiles", e.target.value)} placeholder="690" aria-invalid={!!errors.loadedMiles} />
            </Field>
          </div>

          <div className="mt-4 rounded-xl border border-slate-200 p-4">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-bold tracking-wider text-slate-600 uppercase">Extra pay on this load</p>
              <button type="button" onClick={() => setV((p) => ({ ...p, charges: [...p.charges, { type: "DETENTION", amount: "", note: "" }] }))} className="flex items-center gap-1.5 text-sm font-semibold text-slate-800 hover:text-slate-600">
                <CirclePlus className="size-4" /> Add detention / layover / lumper / TONU / extra stop
              </button>
            </div>
            {v.charges.length === 0 && <p className="text-sm text-slate-400">None.</p>}
            {v.charges.map((c, i) => (
              <div key={i} className="mt-2 grid gap-2 sm:grid-cols-[200px_140px_1fr_32px]">
                <NativeSelect value={c.type} onChange={(e) => setCharge(i, "type", e.target.value)}>
                  {Object.entries(CHARGE_TYPES).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                </NativeSelect>
                <TextInput inputMode="decimal" className="font-mono" placeholder="150.00" value={c.amount} onChange={(e) => setCharge(i, "amount", e.target.value)} aria-invalid={!!errors[`charges.${i}.amount`]} />
                <TextInput placeholder="Note (optional)" value={c.note ?? ""} onChange={(e) => setCharge(i, "note", e.target.value)} />
                <button type="button" onClick={() => setV((p) => ({ ...p, charges: p.charges.filter((_, j) => j !== i) }))} className="text-slate-400 hover:text-red-600" aria-label="Remove line"><Trash2 className="size-4" /></button>
              </div>
            ))}
          </div>

          <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 rounded-lg bg-slate-50 px-4 py-3 font-mono text-sm text-slate-600">
            <span>Rate <b className="text-slate-900">{formatMoney(rateCents)}</b></span>
            <span>+ Extras <b className="text-slate-900">{formatMoney(extras)}</b></span>
            <span>= Load total <b className="text-slate-900">{formatMoney(rateCents + extras)}</b></span>
            <span>Rate/mi <b className="text-slate-900">{formatPerMile(rateCents + extras, total)}</b></span>
            <span>Deadhead <b className="text-slate-900">{Math.max(0, total - loaded)} mi</b></span>
            {rcCents != null && Number.isFinite(rcCents) && rcCents !== rateCents + extras && (
              <span className="text-orange-700">Rate con says {formatMoney(rcCents)} — differs by {formatMoney(Math.abs(rcCents - rateCents - extras))}</span>
            )}
          </div>
          <Field label="Dispatch Notes" className="mt-4">
            <TextArea value={v.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Special instructions…" />
          </Field>
        </div>
      </div>
      </div>
    </Modal>
  );
}
