"use client";

import { Loader2 } from "lucide-react";
import type { PayMethod } from "@prisma/client";
import { Modal } from "@/components/common/modal";
import { Field, NativeSelect, TextArea, TextInput } from "@/components/common/form";
import { Button } from "@/components/ui/button";
import { useForm } from "@/components/common/use-form";
import { useHosEnabled } from "@/components/common/lists-context";
import { PapersPanel } from "@/components/common/papers-panel";
import { saveDriver, type DriverInput } from "@/app/actions/fleet";
import { toDateInput } from "@/lib/dates";
import type { DriverRow, TruckOption } from "./drivers-view";

export type DriverFormValues = DriverInput & { hosHoursLeft: string };

const RATE_HINT: Record<PayMethod, string> = {
  PER_LOADED_MILE: "Dollars per loaded mile, e.g. 0.65",
  PER_TOTAL_MILE: "Dollars per total mile, e.g. 0.58",
  PERCENT_GROSS: "Percent of the load total (rate + extra pay), e.g. 26",
  FLAT_PER_LOAD: "Dollars per load, e.g. 450",
};

export function emptyDriverForm(): DriverFormValues {
  return {
    name: "", phone: "", email: "", taxClass: "C1099", payMethod: "PERCENT_GROSS", payRate: "25", status: "AVAILABLE",
    homeTerminal: "", currentLocation: "", hosHoursLeft: "11", safetyRating: "EXCELLENT",
    cdlNumber: "", cdlState: "TX", cdlExpiry: "", medicalExpiry: "", hireDate: "", truckId: "",
    dqMvr: false, dqDrugTest: false, dqClearinghouse: false, dqRoadTest: false, dqTaxForm: false, active: true,
    address: "", emergencyName: "", emergencyPhone: "", taxId: "", paymentMethod: "", notes: "", employmentStatus: "ACTIVE", endDate: "",
  };
}

export function rateToInput(method: PayMethod, rate: number): string {
  return method === "PERCENT_GROSS" ? String(rate / 100) : (rate / 100).toFixed(2);
}

export function driverToForm(d: DriverRow): DriverFormValues {
  return {
    name: d.name, phone: d.phone, email: d.email ?? "",
    // "W-2 Company Driver" can't be picked any more; saving switches the driver to 1099.
    taxClass: "C1099", payMethod: d.payMethod,
    payRate: rateToInput(d.payMethod, d.payRate), status: d.status, homeTerminal: d.homeTerminal ?? "",
    currentLocation: d.currentLocation ?? "", hosHoursLeft: String(d.hosHoursLeft), safetyRating: d.safetyRating,
    cdlNumber: d.cdlNumber, cdlState: d.cdlState, cdlExpiry: toDateInput(d.cdlExpiry), medicalExpiry: toDateInput(d.medicalExpiry),
    hireDate: toDateInput(d.hireDate), truckId: d.truckId ?? "",
    dqMvr: d.dqMvr, dqDrugTest: d.dqDrugTest, dqClearinghouse: d.dqClearinghouse, dqRoadTest: d.dqRoadTest, dqTaxForm: d.dqTaxForm,
    active: d.active,
    address: d.address ?? "", emergencyName: d.emergencyName ?? "", emergencyPhone: d.emergencyPhone ?? "", taxId: d.taxId ?? "",
    paymentMethod: d.paymentMethod ?? "", notes: d.notes ?? "", employmentStatus: d.employmentStatus as "ACTIVE", endDate: toDateInput(d.endDate),
  };
}

export function DriverForm({
  id, initial, onLoad, trucks, drivers, canEdit, showPay, dqCategories, onClose,
}: {
  id: string | null;
  initial: DriverFormValues;
  onLoad: boolean;
  trucks: TruckOption[];
  drivers: DriverRow[];
  canEdit: boolean;
  showPay: boolean;
  dqCategories: string[];
  onClose: () => void;
}) {
  const { values: v, set, bind, errors, pending, submit } = useForm(initial);
  const holder = (truckId: string) => drivers.find((d) => d.truckId === truckId && d.id !== id);
  const hosOn = useHosEnabled();
  const wasW2 = id ? drivers.find((d) => d.id === id)?.taxClass === "W2" : false;

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={id ? `${canEdit ? "Edit " : ""}Driver — ${initial.name}` : "Onboard New Driver"}
      size="xl"
      footer={
        <>
          <Button variant="outline" className="h-10 px-5" onClick={onClose}>{canEdit ? "Cancel" : "Close"}</Button>
          {canEdit && (
            <Button className="h-10 px-5" disabled={pending} onClick={() => submit((x) => saveDriver(id, x), onClose)}>
              {pending && <Loader2 className="animate-spin" />} {id ? "Save Driver" : "Onboard Driver"}
            </Button>
          )}
        </>
      }
    >
      <fieldset disabled={!canEdit} className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Full Legal Name" required error={errors.name}><TextInput {...bind("name")} /></Field>
          <Field label="Phone Number" required error={errors.phone}><TextInput {...bind("phone")} placeholder="(214) 555-0100" /></Field>
          <Field label="Email" error={errors.email}><TextInput type="email" {...bind("email")} /></Field>
          <Field label="Address" className="sm:col-span-3" error={errors.address}><TextInput {...bind("address")} placeholder="Street, city, state, ZIP" /></Field>
          <Field label="Emergency contact" error={errors.emergencyName}><TextInput {...bind("emergencyName")} /></Field>
          <Field label="Emergency phone" error={errors.emergencyPhone}><TextInput {...bind("emergencyPhone")} /></Field>
          <Field label="Hire / start date" error={errors.hireDate}><TextInput type="date" {...bind("hireDate")} /></Field>
        </div>

        {showPay && (
          <div className="grid gap-4 border-t border-slate-200 pt-5 sm:grid-cols-3">
            <Field label="Tax Classification" required hint={wasW2 ? "This driver was W-2. Saving switches them to 1099." : "Everyone is a 1099 contractor. No tax is taken out of pay."}>
              <NativeSelect {...bind("taxClass")} className="font-semibold">
                <option value="C1099">1099 OWNER-OPERATOR / CONTRACTOR</option>
              </NativeSelect>
            </Field>
            <Field label="Pay Method" required>
              <NativeSelect {...bind("payMethod")}>
                <option value="PERCENT_GROSS">Percent of the load (%)</option>
                <option value="PER_LOADED_MILE">Per Loaded Mile ($/mi)</option>
                <option value="PER_TOTAL_MILE">Per Total Mile ($/mi)</option>
                <option value="FLAT_PER_LOAD">Flat Per Load ($)</option>
              </NativeSelect>
            </Field>
            <Field label="Pay Rate Value" required error={errors.payRate} hint={id ? "Applies to loads dispatched from now on." : RATE_HINT[v.payMethod]}>
              <TextInput inputMode="decimal" className="font-mono" {...bind("payRate")} />
            </Field>
            <Field label="How they are paid" error={errors.paymentMethod}><TextInput {...bind("paymentMethod")} placeholder="Direct deposit, Zelle, check…" /></Field>
            <Field label="Tax ID from W-9 (SSN / EIN)" hint="Used on the year-end 1099 report" error={errors.taxId}><TextInput className="font-mono" {...bind("taxId")} /></Field>
          </div>
        )}

        <div className="grid gap-4 border-t border-slate-200 pt-5 sm:grid-cols-3">
          <Field label="CDL License Number" required error={errors.cdlNumber}><TextInput className="font-mono" {...bind("cdlNumber")} placeholder="TX-CDL-000000" /></Field>
          <Field label="CDL State" error={errors.cdlState}><TextInput maxLength={2} className="uppercase" {...bind("cdlState")} /></Field>
          <Field label="CDL Expiration Date" required error={errors.cdlExpiry}><TextInput type="date" {...bind("cdlExpiry")} /></Field>
          <Field label="DOT Medical Card Expiration" required error={errors.medicalExpiry}><TextInput type="date" {...bind("medicalExpiry")} /></Field>
          <Field label="Usual truck" hint="Fills in automatically when this driver is put on a load">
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
            <NativeSelect {...bind("status")} disabled={onLoad || !canEdit}>
              {onLoad && <option value="ON_LOAD">On load</option>}
              <option value="AVAILABLE">Available</option>
              <option value="OFF_DUTY">Off duty</option>
            </NativeSelect>
          </Field>
          <Field label="Home Terminal"><TextInput {...bind("homeTerminal")} placeholder="Fort Worth, TX" /></Field>
          <Field label="Current Location"><TextInput {...bind("currentLocation")} placeholder="Dallas, TX" /></Field>
          {hosOn && <Field label="Hours of Service Left" error={errors.hosHoursLeft}><TextInput inputMode="decimal" className="font-mono" {...bind("hosHoursLeft")} /></Field>}
          <Field label="Safety Rating">
            <NativeSelect {...bind("safetyRating")}>
              {["EXCELLENT", "GOOD", "FAIR", "PROBATION"].map((r) => <option key={r}>{r}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Account">
            <NativeSelect value={v.active ? "1" : "0"} onChange={(e) => set("active", e.target.value === "1")} disabled={onLoad || !canEdit}>
              <option value="1">Active</option>
              <option value="0">Archived (hidden from dispatch)</option>
            </NativeSelect>
          </Field>
          <Field label="With the company" error={errors.employmentStatus}>
            <NativeSelect {...bind("employmentStatus")} disabled={onLoad || !canEdit}>
              <option value="ACTIVE">Active</option>
              <option value="TERMINATED">Terminated</option>
              <option value="RESIGNED">Resigned</option>
            </NativeSelect>
          </Field>
          {v.employmentStatus !== "ACTIVE" && <Field label="Date they left" required error={errors.endDate}><TextInput type="date" {...bind("endDate")} /></Field>}
          <Field label="Notes" className="sm:col-span-3"><TextArea {...bind("notes")} /></Field>
        </div>
      </fieldset>

      {id ? (
        <div className="mt-5">
          <PapersPanel entityType="Driver" entityId={id} title="Driver papers & DQ file — each item needs the paper and its date" suggest={["CDL", "Medical Card", ...dqCategories]} />
        </div>
      ) : (
        <p className="mt-5 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">After saving, open the driver again to upload the CDL, medical card and DQ file papers ({dqCategories.join(", ")}). Missing papers become tasks.</p>
      )}
    </Modal>
  );
}
