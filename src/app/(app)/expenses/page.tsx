import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { ExpensesView } from "./expenses-view";
import { recordMonthlyExpenses } from "@/lib/recurring";

export const metadata = { title: "Expenses · Trucking ERP" };

export default async function ExpensesPage() {
  const user = await requireUser("expenses:view");
  // Insurance premiums and monthly repeating expenses for this month are recorded first (never twice).
  await recordMonthlyExpenses(null).catch((e) => console.error("monthly expenses", e));
  const [expenses, trucks, trailers, pairs, recurring] = await Promise.all([
    db.expense.findMany({ orderBy: [{ date: "desc" }, { createdAt: "desc" }], include: { truck: { select: { unitNumber: true } }, trailer: { select: { unitNumber: true } } } }),
    db.truck.findMany({ orderBy: { unitNumber: "asc" }, select: { id: true, unitNumber: true } }),
    db.trailer.findMany({ orderBy: { unitNumber: "asc" }, select: { id: true, unitNumber: true } }),
    db.truckPair.findMany({ include: { truckA: { select: { unitNumber: true } }, truckB: { select: { unitNumber: true } } } }),
    db.recurringExpense.findMany({ orderBy: { name: "asc" } }),
  ]);
  return <ExpensesView expenses={expenses} trucks={trucks} trailers={trailers} pairs={pairs} recurring={recurring} canEdit={can(user.role, "expenses:edit")} />;
}
