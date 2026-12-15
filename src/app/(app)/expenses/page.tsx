import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { ExpensesView } from "./expenses-view";

export const metadata = { title: "Expenses · Trucking ERP" };

export default async function ExpensesPage() {
  const user = await requireUser("expenses:view");
  const [expenses, trucks] = await Promise.all([
    db.expense.findMany({ orderBy: [{ date: "desc" }, { createdAt: "desc" }], include: { truck: { select: { unitNumber: true } } } }),
    db.truck.findMany({ orderBy: { unitNumber: "asc" }, select: { id: true, unitNumber: true } }),
  ]);
  return <ExpensesView expenses={expenses} trucks={trucks} canEdit={can(user.role, "expenses:edit")} />;
}
