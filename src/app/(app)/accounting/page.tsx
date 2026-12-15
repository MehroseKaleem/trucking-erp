import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { AccountingView } from "./accounting-view";

export const metadata = { title: "Accounting & AR · Trucking ERP" };

export default async function AccountingPage() {
  const user = await requireUser("ar:view");
  const [invoices, readyToInvoice] = await Promise.all([
    db.invoice.findMany({
      orderBy: [{ status: "asc" }, { dueDate: "asc" }],
      include: {
        customer: { select: { name: true, mcNumber: true, quickPayBps: true } },
        load: { select: { loadNumber: true, commodity: true } },
        payments: { orderBy: { date: "desc" } },
      },
    }),
    db.load.findMany({
      where: { status: "DELIVERED" },
      orderBy: { deliveredAt: "asc" },
      select: { id: true, loadNumber: true, rateCents: true, extrasCents: true, deliveredAt: true, customer: { select: { name: true, paymentTermsDays: true } } },
    }),
  ]);
  return <AccountingView invoices={invoices} readyToInvoice={readyToInvoice} canEdit={can(user.role, "ar:edit")} />;
}
