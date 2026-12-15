import type { Role } from "@prisma/client";
import { ACCOUNTANT_DOC_CATEGORIES } from "./catalog";

export type DocRef = { entityType: string; entityId: string | null; category: string };
export type Viewer = { role: Role; driverId: string | null; dispatcherId?: string | null };
/** For drivers: which records are "theirs" (their truck, their trailer, their loads). */
export type DriverScope = { truckIds: string[]; trailerIds: string[]; loadIds: string[] };

/** Company papers a driver carries: insurance, MC authority, UCR, IFTA (and the rest of the cab packet). */
export const DRIVER_COMPANY_CATEGORIES = [
  "Insurance", "Operating Authority", "UCR", "IFTA", "IRP / Cab Card", "BOC-3",
  "ELD User Manual", "ELD Data-Transfer Instructions", "ELD Malfunction Instructions", "Blank Paper Logs (8 days)", "State Permit", "Oversize / Overweight Permit",
];

/**
 * Who sees papers: Owner and Fleet Manager — everything. Dispatcher — all truck, trailer and load papers.
 * Accountant — insurance, IFTA, UCR, lease papers (plus load and pay papers). Driver — only their own.
 */
export function canViewDoc(v: Viewer, d: DocRef, scope?: DriverScope): boolean {
  switch (v.role) {
    case "OWNER":
    case "FLEET":
      return true;
    case "DISPATCHER":
      return ["Truck", "Trailer", "Load", "InsurancePolicy"].includes(d.entityType);
    case "ACCOUNTANT":
      return ["Load", "PayStatement"].includes(d.entityType) || ACCOUNTANT_DOC_CATEGORIES.includes(d.category) || d.entityType === "InsurancePolicy";
    case "DRIVER": {
      if (!v.driverId) return false;
      if (d.entityType === "Driver") return d.entityId === v.driverId;
      if (d.entityType === "Company") return DRIVER_COMPANY_CATEGORIES.includes(d.category);
      if (!scope || !d.entityId) return false;
      if (d.entityType === "Truck") return scope.truckIds.includes(d.entityId);
      if (d.entityType === "Trailer") return scope.trailerIds.includes(d.entityId);
      if (d.entityType === "Load") return scope.loadIds.includes(d.entityId);
      if (d.entityType === "InsurancePolicy") return true; // only policies covering their units are listed
      return false;
    }
  }
}

/** Who can upload / replace papers. */
export function canEditDoc(v: Viewer, d: DocRef, scope?: DriverScope): boolean {
  switch (v.role) {
    case "OWNER":
      return true;
    case "FLEET":
      return d.entityType !== "PayStatement";
    case "DISPATCHER":
      return d.entityType === "Load";
    case "ACCOUNTANT":
      return ["Load", "PayStatement"].includes(d.entityType) || (d.entityType === "Company" && ACCOUNTANT_DOC_CATEGORIES.includes(d.category));
    case "DRIVER":
      // Drivers upload their own CDL / medical card / papers, and BOL / POD / temperature records for their loads.
      if (d.entityType === "Driver") return d.entityId === v.driverId;
      if (d.entityType === "Load") return !!d.entityId && !!scope?.loadIds.includes(d.entityId);
      return false;
  }
}
