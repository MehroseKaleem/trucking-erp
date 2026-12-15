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
  | "driverpay:view" // pay rates and paid totals on Drivers (not for Dispatchers)
  | "tasks:view"
  | "owners:view" | "owners:edit"
  | "policies:view" | "policies:edit"
  | "advances:view" | "advances:edit"
  | "team:view" | "team:edit"
  | "checks:view"
  | "settlements:own" // a dispatcher prepares their own weekly settlement
  | "hiring:manage" | "letters:manage" | "timeoff:decide"
  | "incidents:report" | "incidents:money"
  | "driver-portal";

const ALL: Permission[] = [
  "dashboard:view", "loads:view", "loads:edit", "loads:status", "dispatch",
  "drivers:view", "drivers:edit", "dispatchers:view", "dispatchers:edit",
  "fleet:view", "fleet:edit", "customers:view", "customers:edit",
  "settlements:view", "settlements:create", "settlements:pay",
  "ar:view", "ar:edit", "expenses:view", "expenses:edit", "fuel:view", "fuel:edit",
  "maintenance:view", "maintenance:edit", "documents:view", "documents:edit",
  "reports:view", "reports:export", "users:manage", "settings:manage", "audit:view",
  "driverpay:view", "tasks:view", "owners:view", "owners:edit", "policies:view", "policies:edit", "advances:view", "advances:edit",
  "team:view", "team:edit", "checks:view", "hiring:manage", "letters:manage", "timeoff:decide", "incidents:report", "incidents:money",
];

// Each role sees only the screens for its own job. Only the Owner sees everything.
export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  OWNER: ALL,
  // Loads, dispatch board, driver availability, equipment, brokers, and their own commission card.
  // Truck & trailer papers: view and print. Driver pay: hidden.
  DISPATCHER: [
    "loads:view", "loads:edit", "loads:status", "dispatch",
    "drivers:view", "fleet:view", "customers:view", "customers:edit", "dispatchers:view",
    "documents:view", "tasks:view", "settlements:own", "incidents:report",
  ],
  // Money: dashboard, loads (read-only), driver pay, invoices, expenses, fuel, reports.
  // Accountant sees insurance, IFTA, UCR and lease papers.
  ACCOUNTANT: [
    "dashboard:view", "loads:view", "customers:view",
    "settlements:view", "settlements:create", "settlements:pay", "ar:view", "ar:edit",
    "expenses:view", "expenses:edit", "fuel:view", "fuel:edit", "reports:view", "reports:export", "audit:view",
    "drivers:view", "driverpay:view", "documents:view", "tasks:view", "owners:view", "policies:view", "policies:edit",
    "advances:view", "advances:edit", "team:view", "checks:view", "incidents:money",
  ],
  // Equipment: trucks, trailers, maintenance, compliance documents, fuel.
  FLEET: [
    "fleet:view", "fleet:edit", "maintenance:view", "maintenance:edit", "documents:view", "documents:edit", "fuel:view", "fuel:edit",
    "drivers:view", "tasks:view", "policies:view", "hiring:manage", "incidents:report",
  ],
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
