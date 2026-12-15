"use client";

import { useState, useTransition } from "react";
import { CirclePlus, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { EquipmentType } from "@prisma/client";
import { Modal } from "@/components/common/modal";
import { Field, NativeSelect, TextArea, TextInput } from "@/components/common/form";
import { Button } from "@/components/ui/button";
import { EQUIPMENT_FORM_LABEL } from "@/components/common/status";
import { createLoad, updateLoad, type LoadInput } from "@/app/actions/loads";
import { dollarsToCents, formatMoney, formatPerMile } from "@/lib/money";
import type { CustomerOption } from "@/lib/queries";

type StopForm = LoadInput["stops"][number];

export type LoadFormValues = Omit<LoadInput, "weightLbs" | "totalMiles" | "loadedMiles"> & {
  weightLbs: string;
  totalMiles: string;
  loadedMiles: string;
};

const blankStop = (type: "PICKUP" | "DELIVERY"): StopForm => ({
  type,
  facilityName: "",
  address: "",
  city: "",
  state: "TX",
  zip: "",
  appointmentDate: "",
  appointmentTime: "",
  contactName: "",
  contactPhone: "",
});

export function emptyLoadForm(customerId = ""): LoadFormValues {
  return {
    customerId,
    brokerLoadNumber: "",
    rateConNumber: "",
    equipmentType: "DRY_VAN",
    commodity: "",
    weightLbs: "",
    temperature: "",
    totalMiles: "",
    loadedMiles: "",
    rate: "",
    fuelAdvance: "",
    notes: "",
    stops: [blankStop("PICKUP"), blankStop("DELIVERY")],
  };
}

export function LoadForm({
  open,
  onOpenChange,
  customers,
  initial,
  loadId,
  loadNumber,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  customers: CustomerOption[];
  initial: LoadFormValues;
  loadId?: string;
  loadNumber?: string;
}) {
  const [v, setV] = useState<LoadFormValues>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const editing = Boolean(loadId);

  const set = <K extends keyof LoadFormValues>(k: K, val: LoadFormValues[K]) => setV((p) => ({ ...p, [k]: val }));
  const setStop = (i: number, k: keyof StopForm, val: string) =>
    setV((p) => ({ ...p, stops: p.stops.map((s, j) => (j === i ? { ...s, [k]: val } : s)) }));
  const addStop = () => setV((p) => ({ ...p, stops: [...p.stops, blankStop("DELIVERY")] }));
  const removeStop = (i: number) => setV((p) => ({ ...p, stops: p.stops.filter((_, j) => j !== i) }));

  const total = Number(v.totalMiles) || 0;
  const loaded = Number(v.loadedMiles) || 0;
  const rateCents = dollarsToCents(v.rate || "0") || 0;

  const submit = () => {
    start(async () => {
      const payload: LoadInput = {
        ...v,
        weightLbs: v.weightLbs as unknown as number,
        totalMiles: v.totalMiles as unknown as number,
        loadedMiles: v.loadedMiles as unknown as number,
      };
      const res = editing ? await updateLoad(loadId!, payload) : await createLoad(payload);
      if (res.ok) {
        toast.success(res.message);
        setErrors({});
        onOpenChange(false);
      } else {
        setErrors(res.fieldErrors ?? {});
        toast.error(res.error);
      }
    });
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={editing ? `Edit Load ${loadNumber}` : "Book New Freight Load"}
      description="Complete multi-stop route, equipment, and rate confirmation"
      size="lg"
      footer={
        <>
          <Button variant="outline" className="h-10 px-5" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button className="h-10 px-5" onClick={submit} disabled={pending}>
            {pending && <Loader2 className="animate-spin" />} {editing ? "Save Changes" : "Book Load"}
          </Button>
        </>
      }
    >
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Broker / Shipper" required error={errors.customerId}>
            <NativeSelect value={v.customerId} onChange={(e) => set("customerId", e.target.value)} aria-invalid={!!errors.customerId}>
              <option value="">Select customer…</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.mcNumber ? ` (MC #${c.mcNumber})` : ""}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Broker Load #">
            <TextInput value={v.brokerLoadNumber} onChange={(e) => set("brokerLoadNumber", e.target.value)} placeholder="BL-81058" />
          </Field>
          <Field label="Rate Confirmation #">
            <TextInput value={v.rateConNumber} onChange={(e) => set("rateConNumber", e.target.value)} placeholder="RC-9841" />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Equipment Type" required>
            <NativeSelect value={v.equipmentType} onChange={(e) => set("equipmentType", e.target.value as EquipmentType)}>
              {Object.entries(EQUIPMENT_FORM_LABEL).map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Commodity" error={errors.commodity}>
            <TextInput value={v.commodity} onChange={(e) => set("commodity", e.target.value)} placeholder="Consumer Goods" aria-invalid={!!errors.commodity} />
          </Field>
          <Field label="Weight (lbs)" required error={errors.weightLbs}>
            <TextInput inputMode="numeric" className="font-mono" value={v.weightLbs} onChange={(e) => set("weightLbs", e.target.value)} placeholder="38000" aria-invalid={!!errors.weightLbs} />
          </Field>
          <Field label="Temperature (if Reefer)">
            <TextInput value={v.temperature} onChange={(e) => set("temperature", e.target.value)} placeholder="-10 F Continuous" disabled={v.equipmentType !== "REEFER"} />
          </Field>
        </div>

        <div className="border-t border-slate-200 pt-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold tracking-wider text-slate-800 uppercase">Route Stops &amp; Appointments ({v.stops.length} stops)</h3>
            <button type="button" onClick={addStop} className="flex shrink-0 items-center gap-1.5 text-sm font-semibold whitespace-nowrap text-slate-800 hover:text-slate-600">
              <CirclePlus className="size-4" /> Add Drop/Stop
            </button>
          </div>
          {errors.stops && <p className="mb-3 text-sm text-red-600">{errors.stops}</p>}
          <div className="space-y-4">
            {v.stops.map((s, i) => (
              <div key={i} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-sm font-bold text-slate-900">
                    Stop #{i + 1}: {s.type === "PICKUP" ? "PICKUP" : "DELIVERY"}
                  </p>
                  {v.stops.length > 2 && (
                    <button type="button" onClick={() => removeStop(i)} className="text-slate-400 hover:text-red-600" aria-label="Remove stop">
                      <Trash2 className="size-4" />
                    </button>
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
                  <Field label="Street Address">
                    <TextInput className="bg-white" value={s.address} onChange={(e) => setStop(i, "address", e.target.value)} placeholder="100 Industrial Blvd" />
                  </Field>
                  <Field label="City" error={errors[`stops.${i}.city`]}>
                    <TextInput className="bg-white" value={s.city} onChange={(e) => setStop(i, "city", e.target.value)} placeholder="Fort Worth" />
                  </Field>
                  <Field label="State" error={errors[`stops.${i}.state`]}>
                    <TextInput className="bg-white uppercase" maxLength={2} value={s.state} onChange={(e) => setStop(i, "state", e.target.value)} />
                  </Field>
                  <Field label="ZIP">
                    <TextInput className="bg-white" value={s.zip} onChange={(e) => setStop(i, "zip", e.target.value)} />
                  </Field>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <Field label="Appointment Date" required error={errors[`stops.${i}.appointmentDate`]}>
                    <TextInput className="bg-white" type="date" value={s.appointmentDate} onChange={(e) => setStop(i, "appointmentDate", e.target.value)} />
                  </Field>
                  <Field label="Appointment Time" hint="Optional" error={errors[`stops.${i}.appointmentTime`]}>
                    <TextInput className="bg-white" type="time" value={s.appointmentTime} onChange={(e) => setStop(i, "appointmentTime", e.target.value)} />
                  </Field>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <Field label="Contact Name">
                    <TextInput className="bg-white" value={s.contactName} onChange={(e) => setStop(i, "contactName", e.target.value)} />
                  </Field>
                  <Field label="Contact Phone">
                    <TextInput className="bg-white" value={s.contactPhone} onChange={(e) => setStop(i, "contactPhone", e.target.value)} placeholder="(214) 555-0100" />
                  </Field>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="border-t border-slate-200 pt-5">
          <h3 className="mb-3 text-sm font-bold tracking-wider text-slate-800 uppercase">Rate &amp; Mileage</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Line Haul Rate ($)" required error={errors.rate}>
              <TextInput inputMode="decimal" className="font-mono" value={v.rate} onChange={(e) => set("rate", e.target.value)} placeholder="2250.00" aria-invalid={!!errors.rate} />
            </Field>
            <Field label="Total Miles" required error={errors.totalMiles}>
              <TextInput inputMode="numeric" className="font-mono" value={v.totalMiles} onChange={(e) => set("totalMiles", e.target.value)} placeholder="735" aria-invalid={!!errors.totalMiles} />
            </Field>
            <Field label="Loaded Miles" required error={errors.loadedMiles}>
              <TextInput inputMode="numeric" className="font-mono" value={v.loadedMiles} onChange={(e) => set("loadedMiles", e.target.value)} placeholder="690" aria-invalid={!!errors.loadedMiles} />
            </Field>
            <Field label="Fuel Advance ($)" error={errors.fuelAdvance}>
              <TextInput inputMode="decimal" className="font-mono" value={v.fuelAdvance} onChange={(e) => set("fuelAdvance", e.target.value)} placeholder="0.00" />
            </Field>
          </div>
          <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 rounded-lg bg-slate-50 px-4 py-3 font-mono text-sm text-slate-600">
            <span>Revenue <b className="text-slate-900">{formatMoney(rateCents)}</b></span>
            <span>Rate/mi <b className="text-slate-900">{formatPerMile(rateCents, total)}</b></span>
            <span>Deadhead <b className="text-slate-900">{Math.max(0, total - loaded)} mi</b></span>
          </div>
          <Field label="Dispatch Notes" className="mt-4">
            <TextArea value={v.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Lumper, detention, special instructions…" />
          </Field>
        </div>
      </div>
    </Modal>
  );
}
