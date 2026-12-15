"use client";

import { Loader2 } from "lucide-react";
import type { PayMethod } from "@prisma/client";
import { Modal } from "@/components/common/modal";
import { Field, NativeSelect, TextInput } from "@/components/common/form";
import { Button } from "@/components/ui/button";
import { useForm } from "@/components/common/use-form";
import { saveDriver, type DriverInput } from "@/app/actions/fleet";
import { toDateInput } from "@/lib/dates";
import type { DriverRow, TruckOption } from "./drivers-view";

export type DriverFormValues = DriverInput & { hosHoursLeft: string };

const DQ_ITEMS: [keyof DriverFormValues, string][] = [
  ["dqMvr", "MVR Report Pulled"],
  ["dqDrugTest", "Pre-Employment Drug Test"],
  ["dqClearinghouse", "FMCSA Clearinghouse Query"],
  ["dqRoadTest", "Road Test Certificate"],
  ["dqTaxForm", "W-4 / W-9 Tax Form"],
];

const RATE_HINT: Record<PayMethod, string> = {
  PER_LOADED_MILE: "Dollars per loaded mile, e.g. 0.65",
  PER_TOTAL_MILE: "Dollars per total mile, e.g. 0.58",
  PERCENT_GROSS: "Percent of the load's line-haul rate, e.g. 26",
  FLAT_PER_LOAD: "Dollars per load, e.g. 450",
};

export function emptyDriverForm(): DriverFormValues {
  return {
    name: "", phone: "", email: "", taxClass: "W2", payMethod: "PER_LOADED_MILE", payRate: "0.65", status: "AVAILABLE",
    homeTerminal: "", currentLocation: "", hosHoursLeft: "11", safetyRating: "EXCELLENT",
    cdlNumber: "", cdlState: "TX", cdlExpiry: "2028-01-01", medicalExpiry: "2027-01-01", hireDate: "", truckId: "",
    dqMvr: true, dqDrugTest: true, dqClearinghouse: true, dqRoadTest: true, dqTaxForm: true, active: true,
  };
}

export function rateToInput(method: PayMethod, rate: number): string {
  return method === "PERCENT_GROSS" ? String(rate / 100) : (rate / 100).toFixed(2);
}

export function driverToForm(d: DriverRow): DriverFormValues {
  return {
    name: d.name, phone: d.phone, email: d.email ?? "", taxClass: d.taxClass, payMethod: d.payMethod,
    payRate: rateToInput(d.payMethod, d.payRate), status: d.status, homeTerminal: d.homeTerminal ?? "",
    currentLocation: d.currentLocation ?? "", hosHoursLeft: String(d.hosHoursLeft), safetyRating: d.safetyRating,
    cdlNumber: d.cdlNumber, cdlState: d.cdlState, cdlExpiry: toDateInput(d.cdlExpiry), medicalExpiry: toDateInput(d.medicalExpiry),
    hireDate: toDateInput(d.hireDate), truckId: d.truckId ?? "",
    dqMvr: d.dqMvr, dqDrugTest: d.dqDrugTest, dqClearinghouse: d.dqClearinghouse, dqRoadTest: d.dqRoadTest, dqTaxForm: d.dqTaxForm,
    active: d.active,
  };
}

export function DriverForm({
  id,
  initial,
  onLoad,
  trucks,
  drivers,
  onClose,
}: {
  id: string | null;
  initial: DriverFormValues;
  onLoad: boolean;
  trucks: TruckOption[];
  drivers: DriverRow[];
  onClose: () => void;
}) {
  const { values: v, set, bind, errors, pending, submit } = useForm(initial);
  const holder = (truckId: string) => drivers.find((d) => d.truckId === truckId && d.id !== id);

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={id ? `Edit Driver — ${initial.name}` : "Onboard New Driver"}
      size="lg"
      footer={
        <>
          <Button variant="outline" className="h-10 px-5" onClick={onClose}>Cancel</Button>
          <Button className="h-10 px-5" disabled={pending} onClick={() => submit((x) => saveDriver(id, x), onClose)}>
            {pending && <Loader2 className="animate-spin" />} {id ? "Save Driver" : "Onboard Driver"}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Full Legal Name" required error={errors.name}><TextInput {...bind("name")} /></Field>
          <Field label="Phone Number" required error={errors.phone}><TextInput {...bind("phone")} placeholder="(214) 555-0100" /></Field>
          <Field label="Email" error={errors.email}><TextInput type="email" {...bind("email")} /></Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Tax Classification" required>
            <NativeSelect {...bind("taxClass")} className="font-semibold">
              <option value="W2">W-2 COMPANY DRIVER</option>
              <option value="C1099">1099 OWNER-OPERATOR / CONTRACTOR</option>
            </NativeSelect>
          </Field>
          <Field label="Pay Method" required>
            <NativeSelect {...bind("payMethod")}>
              <option value="PER_LOADED_MILE">Per Loaded Mile ($/mi)</option>
              <option value="PER_TOTAL_MILE">Per Total Mile ($/mi)</option>
              <option value="PERCENT_GROSS">Percent of Gross (%)</option>
              <option value="FLAT_PER_LOAD">Flat Per Load ($)</option>
            </NativeSelect>
          </Field>
          <Field label="Pay Rate Value" required error={errors.payRate} hint={id ? "Changes apply to loads dispatched from now on." : RATE_HINT[v.payMethod]}>
            <TextInput inputMode="decimal" className="font-mono" {...bind("payRate")} />
          </Field>
        </div>

        <div className="grid gap-4 border-t border-slate-200 pt-5 sm:grid-cols-3">
          <Field label="CDL License Number" required error={errors.cdlNumber}><TextInput className="font-mono" {...bind("cdlNumber")} placeholder="TX-CDL-000000" /></Field>
          <Field label="CDL State" error={errors.cdlState}><TextInput maxLength={2} className="uppercase" {...bind("cdlState")} /></Field>
          <Field label="CDL Expiration Date" required error={errors.cdlExpiry}><TextInput type="date" {...bind("cdlExpiry")} /></Field>
          <Field label="DOT Medical Card Expiration" required error={errors.medicalExpiry}><TextInput type="date" {...bind("medicalExpiry")} /></Field>
          <Field label="Hire Date" error={errors.hireDate}><TextInput type="date" {...bind("hireDate")} /></Field>
          <Field label="Assigned Truck">
            <NativeSelect {...bind("truckId")}>
              <option value="">Unassigned</option>
              {trucks.map((t) => {
                const h = holder(t.id);
                return (
                  <option key={t.id} value={t.id}>
                    Unit {t.unitNumber} ({t.make}){h ? ` — reassign from ${h.name}` : ""}{t.status === "MAINTENANCE" ? " · in shop" : ""}
                  </option>
                );
              })}
            </NativeSelect>
          </Field>
        </div>

        <div className="grid gap-4 border-t border-slate-200 pt-5 sm:grid-cols-3">
          <Field label="Status" error={errors.status} hint={onLoad ? "On load — changes automatically when the load is delivered." : undefined}>
            <NativeSelect {...bind("status")} disabled={onLoad}>
              {onLoad && <option value="ON_LOAD">On load</option>}
              <option value="AVAILABLE">Available</option>
              <option value="OFF_DUTY">Off duty</option>
            </NativeSelect>
          </Field>
          <Field label="Home Terminal"><TextInput {...bind("homeTerminal")} placeholder="Fort Worth, TX" /></Field>
          <Field label="Current Location"><TextInput {...bind("currentLocation")} placeholder="Dallas, TX" /></Field>
          <Field label="Hours of Service Left" error={errors.hosHoursLeft}><TextInput inputMode="decimal" className="font-mono" {...bind("hosHoursLeft")} /></Field>
          <Field label="Safety Rating">
            <NativeSelect {...bind("safetyRating")}>
              {["EXCELLENT", "GOOD", "FAIR", "PROBATION"].map((r) => <option key={r}>{r}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Account">
            <NativeSelect value={v.active ? "1" : "0"} onChange={(e) => set("active", e.target.value === "1")} disabled={onLoad}>
              <option value="1">Active</option>
              <option value="0">Inactive (hidden from dispatch)</option>
            </NativeSelect>
          </Field>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <p className="mb-3 text-sm font-bold tracking-wide text-slate-800 uppercase">Driver Qualification (DQ) File Checklist</p>
          <div className="grid gap-x-6 gap-y-2 sm:grid-cols-3">
            {DQ_ITEMS.map(([k, label]) => (
              <label key={k} className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-800">
                <input type="checkbox" className="size-4 accent-blue-600" checked={Boolean(v[k])} onChange={(e) => set(k, e.target.checked as never)} />
                {label}
              </label>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}
