import { db } from "./db";

/** Full JSON snapshot of every table (used by the Settings download and scripts/backup.ts). */
export async function exportAllData() {
  const [
    company, users, dispatchers, drivers, trucks, trailers, customers, loads, stops, settlements, payStatements,
    invoices, invoicePayments, expenses, fuelPurchases, maintenance, documents, auditLog,
  ] = await Promise.all([
    db.company.findMany(), db.user.findMany(), db.dispatcher.findMany(), db.driver.findMany(), db.truck.findMany(),
    db.trailer.findMany(), db.customer.findMany(), db.load.findMany(), db.stop.findMany(), db.settlement.findMany(),
    db.payStatement.findMany(), db.invoice.findMany(), db.invoicePayment.findMany(), db.expense.findMany(),
    db.fuelPurchase.findMany(), db.maintenanceRecord.findMany(),
    db.document.findMany().then((ds) => ds.map((d) => ({ ...d, fileData: d.fileData ? Buffer.from(d.fileData).toString("base64") : null }))),
    db.auditLog.findMany(),
  ]);
  return {
    format: "trucking-erp-backup",
    version: 1,
    exportedAt: new Date().toISOString(),
    note: "Money values are in cents. Uploaded document files are included as base64 in documents[].fileData.",
    tables: {
      company, users, dispatchers, drivers, trucks, trailers, customers, loads, stops, settlements, payStatements,
      invoices, invoicePayments, expenses, fuelPurchases, maintenance, documents, auditLog,
    },
  };
}
