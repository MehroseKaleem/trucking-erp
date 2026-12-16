import { AsyncLocalStorage } from "node:async_hooks";
import { PrismaClient } from "@prisma/client";

// More than one company can use the app. Every record carries a companyId, and every query made through
// `db` is limited to the signed-in person's company (or the company set with runAsCompany for jobs).
// `rawDb` skips that and is used only for sign-in and for jobs that loop over companies.

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient; companyStore?: AsyncLocalStorage<string | null> };

// Room for a slow first connection (e.g. the database waking from sleep) inside a transaction.
export const rawDb = globalForPrisma.prisma ?? new PrismaClient({ transactionOptions: { maxWait: 10000, timeout: 15000 } });
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = rawDb;

const companyStore = globalForPrisma.companyStore ?? new AsyncLocalStorage<string | null>();
globalForPrisma.companyStore = companyStore;

/** Run code as one company (daily jobs, public pages opened from a company link, scripts). */
export function runAsCompany<T>(companyId: string | null, fn: () => Promise<T>): Promise<T> {
  return companyStore.run(companyId, fn);
}

async function currentCompanyId(): Promise<string | null> {
  const set = companyStore.getStore();
  if (set !== undefined) return set;
  try {
    const { getCurrentUser } = await import("./auth");
    return (await getCurrentUser())?.companyId ?? null;
  } catch {
    return null; // outside a request (scripts): not limited
  }
}

/** Models that belong to a company. */
const SCOPED = new Set([
  "User", "AuditLog", "Dispatcher", "Driver", "Truck", "TruckPair", "Trailer", "Customer", "Load", "Settlement", "PayStatement", "TeamMember",
  "Advance", "PayPeriod", "Owner", "OwnerShare", "InsurancePolicy", "Invoice", "Expense", "RecurringExpense", "FuelPurchase", "FuelImport",
  "MaintenanceRecord", "Document", "ListItem", "Task", "CheckResolution", "PaperCheck", "TimeOffRequest", "LetterTemplate", "Letter",
  "DriverApplication", "ApplicationLink", "HiringForm", "TireRecord", "Incident",
]);
/** Child records are limited through their parent. */
const CHILD: Record<string, (cid: string) => object> = {
  Stop: (cid) => ({ load: { companyId: cid } }),
  LoadCharge: (cid) => ({ load: { companyId: cid } }),
  PayLine: (cid) => ({ statement: { companyId: cid } }),
  InvoicePayment: (cid) => ({ invoice: { companyId: cid } }),
  TruckEquipment: (cid) => ({ truck: { companyId: cid } }),
  PolicyUnit: (cid) => ({ policy: { companyId: cid } }),
  TaskReminder: (cid) => ({ task: { companyId: cid } }),
};
const LIST_OPS = new Set(["findMany", "findFirst", "findFirstOrThrow", "count", "aggregate", "groupBy", "updateMany", "deleteMany"]);
const UNIQUE_OPS = new Set(["findUnique", "findUniqueOrThrow", "update", "delete"]);

type Args = { where?: Record<string, unknown>; data?: unknown; create?: Record<string, unknown> };

const extended = rawDb.$extends({
  name: "company-scope",
  query: {
    $allModels: {
      async $allOperations({ model, operation, args, query }) {
        const cid = await currentCompanyId();
        if (!cid) return query(args);
        const a = (args ?? {}) as Args;
        if (model === "Company") {
          if (LIST_OPS.has(operation) || UNIQUE_OPS.has(operation)) a.where = { ...(a.where ?? {}), id: cid };
          return query(a as typeof args);
        }
        if (SCOPED.has(model)) {
          if (operation === "create") a.data = { ...(a.data as object), companyId: cid };
          else if (operation === "createMany" || operation === "createManyAndReturn") a.data = (Array.isArray(a.data) ? a.data : [a.data]).map((d) => ({ ...(d as object), companyId: cid }));
          else if (operation === "upsert") {
            a.where = { ...(a.where ?? {}), companyId: cid };
            a.create = { ...(a.create ?? {}), companyId: cid };
          } else if (LIST_OPS.has(operation) || UNIQUE_OPS.has(operation)) a.where = { ...(a.where ?? {}), companyId: cid };
          return query(a as typeof args);
        }
        const child = CHILD[model];
        if (child && LIST_OPS.has(operation)) a.where = { AND: [a.where ?? {}, child(cid)] };
        return query(a as typeof args);
      },
    },
  },
});

/** The database, limited to the current company. */
export const db = extended as unknown as PrismaClient;
