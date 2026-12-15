import type { Prisma } from "@prisma/client";
import { db } from "./db";

type Tx = Prisma.TransactionClient | typeof db;

export type AuditAction =
  | "LOAD_CREATED" | "LOAD_UPDATED" | "LOAD_DELETED" | "LOAD_DISPATCHED" | "LOAD_STATUS_CHANGED"
  | "SETTLEMENT_CREATED" | "SETTLEMENT_PAID" | "SETTLEMENT_ADJUSTED"
  | "STATEMENT_CREATED" | "STATEMENT_APPROVED" | "STATEMENT_PAID" | "STATEMENT_CANCELLED"
  | "INVOICE_CREATED" | "INVOICE_PAID" | "INVOICE_PAYMENT" | "INVOICE_UPDATED"
  | "DRIVER_CREATED" | "DRIVER_UPDATED"
  | "DISPATCHER_CREATED" | "DISPATCHER_UPDATED"
  | "TRUCK_CREATED" | "TRUCK_UPDATED" | "TRAILER_CREATED" | "TRAILER_UPDATED"
  | "CUSTOMER_CREATED" | "CUSTOMER_UPDATED" | "EXPENSE_CREATED" | "EXPENSE_UPDATED" | "EXPENSE_DELETED"
  | "FUEL_CREATED" | "FUEL_DELETED" | "MAINTENANCE_CREATED" | "MAINTENANCE_UPDATED" | "MAINTENANCE_DELETED"
  | "DOCUMENT_CREATED" | "DOCUMENT_UPDATED" | "DOCUMENT_DELETED" | "COMPANY_UPDATED" | "PASSWORD_CHANGED" | "BACKUP_EXPORTED"
  | "USER_LOGIN" | "USER_CREATED" | "USER_UPDATED" | "USER_PASSWORD_RESET" | "USER_IMPERSONATED";

/** Append an audit entry: who did what to which record, and when. */
export async function audit(
  tx: Tx,
  entry: {
    userId: string | null;
    action: AuditAction;
    entityType: string;
    entityId: string;
    summary: string;
    details?: Prisma.InputJsonValue;
  },
) {
  await tx.auditLog.create({ data: entry });
}
