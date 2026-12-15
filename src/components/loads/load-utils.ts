import type { LoadRow } from "@/lib/queries";
import { apptToInputs, fmtAppt } from "@/lib/dates";
import { centsToDollarsInput } from "@/lib/money";
import { lengthInput } from "@/lib/dimensions";
import type { DispatchLoad } from "./dispatch-dialog";
import type { LoadFormValues } from "./load-form";

export const cityState = (s?: { city: string; state: string } | null) => (s ? `${s.city}, ${s.state}` : "—");

export function originOf(l: LoadRow) {
  return l.stops[0];
}
export function destinationOf(l: LoadRow) {
  return l.stops[l.stops.length - 1];
}

export function customerShort(l: LoadRow) {
  return l.customer.shortName || l.customer.name.split(" ")[0];
}

export function toDispatchLoad(l: LoadRow): DispatchLoad {
  return {
    id: l.id,
    loadNumber: l.loadNumber,
    customerName: l.customer.name,
    origin: cityState(originOf(l)),
    destination: cityState(destinationOf(l)),
    pickupLabel: fmtAppt(originOf(l)),
    equipmentType: l.equipmentType,
    totalMiles: l.totalMiles,
    loadedMiles: l.loadedMiles,
    rateCents: l.rateCents,
    extrasCents: l.extrasCents,
    weightLbs: l.weightLbs,
    cargoLengthIn: l.cargoLengthIn,
    cargoWidthIn: l.cargoWidthIn,
    cargoHeightIn: l.cargoHeightIn,
    needsLiftgate: l.needsLiftgate,
  };
}

export function toFormValues(l: LoadRow): LoadFormValues {
  return {
    customerId: l.customerId,
    brokerLoadNumber: l.brokerLoadNumber ?? "",
    rateConNumber: l.rateConNumber ?? "",
    rateConAmount: l.rateConAmountCents != null ? centsToDollarsInput(l.rateConAmountCents) : "",
    equipmentType: l.equipmentType,
    commodity: l.commodity ?? "",
    weightLbs: String(l.weightLbs),
    temperature: l.temperature ?? "",
    cargoLength: lengthInput(l.cargoLengthIn),
    cargoWidth: lengthInput(l.cargoWidthIn),
    cargoHeight: lengthInput(l.cargoHeightIn),
    needsLiftgate: l.needsLiftgate,
    totalMiles: String(l.totalMiles),
    loadedMiles: String(l.loadedMiles),
    rate: centsToDollarsInput(l.rateCents),
    charges: l.charges.map((c) => ({ type: c.type as "DETENTION", amount: centsToDollarsInput(c.amountCents), note: c.note ?? "" })),
    notes: l.notes ?? "",
    stops: l.stops.map((s) => ({
      type: s.type,
      facilityName: s.facilityName ?? "",
      address: s.address ?? "",
      city: s.city,
      state: s.state,
      zip: s.zip ?? "",
      appointmentDate: apptToInputs(s).date,
      appointmentTime: apptToInputs(s).time,
      contactName: s.contactName ?? "",
      contactPhone: s.contactPhone ?? "",
    })),
  };
}

/** Download rows as a CSV file in the browser. */
export function downloadCsv(filename: string, header: string[], rows: (string | number)[][]) {
  const esc = (v: string | number) => {
    let s = String(v ?? "");
    // Stop spreadsheet formula injection (e.g. a broker named "=HYPERLINK(...)"), but keep numbers like -150.00.
    if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [header, ...rows].map((r) => r.map(esc).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
