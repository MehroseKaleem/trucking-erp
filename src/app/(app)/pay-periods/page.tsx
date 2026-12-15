import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { PayPeriodsView } from "./pay-periods-view";

export const metadata = { title: "Pay Periods & Calendar · Trucking ERP" };

export default async function PayPeriodsPage() {
  const user = await requireUser("settlements:view");
  const periods = await db.payPeriod.findMany({ orderBy: { weekStart: "asc" } });
  return <PayPeriodsView periods={periods.map((p) => ({ id: p.id, weekStart: p.weekStart.toISOString().slice(0, 10), weekEnd: p.weekEnd.toISOString().slice(0, 10), payDate: p.payDate.toISOString().slice(0, 10), dispatcherPayDate: p.dispatcherPayDate.toISOString().slice(0, 10) }))} canEdit={can(user.role, "settlements:create")} />;
}
