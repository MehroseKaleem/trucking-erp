import type { Role } from "@prisma/client";

export type Permission =
  | "dashboard:view"
  | "loads:view" | "loads:edit" | "loads:status" | "dispatch"
  | "drivers:view" | "drivers:edit"
  | "dispatchers:view" | "dispatchers:edit"
  | "fleet:view" | "fleet:edit"
  | "customers:view" | "customers:edit"
  | "settlements:view" | "settlements:create" | "settlements:pay"
  | "ar:view" | "ar:edit"
  | "expenses:view" | "expenses:edit"
  | "fuel:view" | "fuel:edit"
  | "maintenance:view" | "maintenance:edit"
  | "documents:view" | "documents:edit"
  | "reports:view" | "reports:export"
  | "users:manage" | "settings:manage" | "audit:view"
  | "driver-portal";

const ALL: Permission[] = [
  "dashboard:view", "loads:view", "loads:edit", "loads:status", "dispatch",
  "drivers:view", "drivers:edit", "dispatchers:view", "dispatchers:edit",
  "fleet:view", "fleet:edit", "customers:view", "customers:edit",
  "settlements:view", "settlements:create", "settlements:pay",
  "ar:view", "ar:edit", "expenses:view", "expenses:edit", "fuel:view", "fuel:edit",
  "maintenance:view", "maintenance:edit", "documents:view", "documents:edit",
  "reports:view", "reports:export", "users:manage", "settings:manage", "audit:view",
];

// Each role sees only the screens for its own job. Only the Owner sees everything.
export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  OWNER: ALL,
  // Loads, dispatch board, driver availability, equipment, brokers, and their own commission card.
  DISPATCHER: [
    "loads:view", "loads:edit", "loads:status", "dispatch",
    "drivers:view", "fleet:view", "customers:view", "customers:edit", "dispatchers:view",
  ],
  // Money: dashboard, loads (read-only), driver pay, invoices, expenses, fuel, reports.
  ACCOUNTANT: [
    "dashboard:view", "loads:view", "customers:view",
    "settlements:view", "settlements:create", "settlements:pay", "ar:view", "ar:edit",
    "expenses:view", "expenses:edit", "fuel:view", "fuel:edit", "reports:view", "reports:export", "audit:view",
  ],
  // Equipment: trucks, trailers, maintenance, compliance documents, fuel.
  FLEET: ["fleet:view", "fleet:edit", "maintenance:view", "maintenance:edit", "documents:view", "documents:edit", "fuel:view", "fuel:edit"],
  // Their own trip and earnings only.
  DRIVER: ["driver-portal"],
};

export function can(role: Role, perm: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(perm);
}

export const ROLE_LABEL: Record<Role, string> = {
  OWNER: "Owner",
  DISPATCHER: "Dispatcher",
  DRIVER: "Driver",
  ACCOUNTANT: "Accountant",
  FLEET: "Fleet",
};

export const ROLE_PERSONA: Record<Role, string> = {
  OWNER: "ADMIN",
  DISPATCHER: "DISPATCHER",
  DRIVER: "DRIVER",
  ACCOUNTANT: "ACCOUNTANT",
  FLEET: "FLEET MANAGER",
};

export const ROLE_PORTAL: Record<Role, string> = {
  OWNER: "Admin Portal",
  DISPATCHER: "Dispatcher Portal",
  DRIVER: "Driver Portal",
  ACCOUNTANT: "Accounting Portal",
  FLEET: "Fleet Portal",
};

export const HOME: Record<Role, string> = {
  OWNER: "/dashboard",
  ACCOUNTANT: "/dashboard",
  DISPATCHER: "/dispatch",
  FLEET: "/trucks",
  DRIVER: "/driver",
};

export function homeFor(role: Role): string {
  return HOME[role];
}
