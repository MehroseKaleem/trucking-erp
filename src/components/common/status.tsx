import type { LoadStatus, DriverStatus, TruckStatus } from "@prisma/client";
import { cn } from "@/lib/utils";

export const LOAD_STATUS_LABEL: Record<LoadStatus, string> = {
  AVAILABLE: "Available",
  BOOKED: "Booked",
  AT_PICKUP: "At Pickup",
  IN_TRANSIT: "In Transit",
  DELIVERED: "Delivered",
  INVOICED: "Invoiced",
  PAID: "Paid",
  CANCELLED: "Cancelled",
};

export const LOAD_STATUS_TEXT: Record<LoadStatus, string> = {
  AVAILABLE: "text-amber-600",
  BOOKED: "text-slate-600",
  AT_PICKUP: "text-sky-600",
  IN_TRANSIT: "text-emerald-600",
  DELIVERED: "text-blue-600",
  INVOICED: "text-purple-600",
  PAID: "text-slate-500",
  CANCELLED: "text-red-500",
};

export const LOAD_STATUS_BAR: Record<LoadStatus, string> = {
  AVAILABLE: "bg-amber-500",
  BOOKED: "bg-blue-600",
  AT_PICKUP: "bg-sky-500",
  IN_TRANSIT: "bg-emerald-500",
  DELIVERED: "bg-indigo-600",
  INVOICED: "bg-purple-600",
  PAID: "bg-slate-500",
  CANCELLED: "bg-red-500",
};

export function LoadStatusText({ status, className }: { status: LoadStatus; className?: string }) {
  const live = status === "IN_TRANSIT" || status === "AT_PICKUP";
  return (
    <span className={cn("inline-flex items-center gap-2 text-sm font-semibold whitespace-nowrap", LOAD_STATUS_TEXT[status], className)}>
      {live && <span className="fx-live" aria-hidden />}
      {LOAD_STATUS_LABEL[status]}
    </span>
  );
}

export const DRIVER_STATUS_LABEL: Record<DriverStatus, string> = { AVAILABLE: "Available", ON_LOAD: "On load", OFF_DUTY: "Off duty" };
const DRIVER_STATUS_STYLE: Record<DriverStatus, string> = {
  AVAILABLE: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  ON_LOAD: "bg-blue-50 text-blue-700 ring-blue-600/20",
  OFF_DUTY: "bg-slate-100 text-slate-600 ring-slate-500/20",
};
export function DriverStatusPill({ status }: { status: DriverStatus }) {
  return (
    <span className={cn("inline-flex rounded-md px-2 py-0.5 text-xs font-semibold whitespace-nowrap ring-1 ring-inset", DRIVER_STATUS_STYLE[status])}>
      {DRIVER_STATUS_LABEL[status]}
    </span>
  );
}

export const TRUCK_STATUS_LABEL: Record<TruckStatus, string> = { AVAILABLE: "Available", IN_TRANSIT: "In Transit", MAINTENANCE: "Maintenance", INACTIVE: "Inactive" };
export const TRUCK_STATUS_TEXT: Record<TruckStatus, string> = {
  AVAILABLE: "text-blue-600",
  IN_TRANSIT: "text-emerald-600",
  MAINTENANCE: "text-orange-600",
  INACTIVE: "text-slate-500",
};

export function ExpiryText({ tone, children }: { tone: "ok" | "warn" | "bad"; children: React.ReactNode }) {
  return <span className={cn("text-xs", tone === "ok" ? "text-emerald-600" : tone === "warn" ? "text-orange-600" : "text-red-600")}>{children}</span>;
}

export const EQUIPMENT_LABEL = {
  DRY_VAN: "Dry Van",
  REEFER: "Reefer",
  FLATBED: "Flatbed",
  STEP_DECK: "Step Deck",
  CONESTOGA: "Conestoga",
  POWER_ONLY: "Power Only",
} as const;

export const EQUIPMENT_FORM_LABEL = {
  DRY_VAN: "53' Dry Van",
  REEFER: "53' Reefer",
  FLATBED: "48' Flatbed",
  STEP_DECK: "Step Deck",
  CONESTOGA: "Conestoga",
  POWER_ONLY: "Power Only",
} as const;
