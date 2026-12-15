import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { CustomersView } from "./customers-view";

export const metadata = { title: "Brokers & Shippers · Trucking ERP" };

export default async function CustomersPage() {
  const user = await requireUser("customers:view");
  const [customers, revenue, balances, company] = await Promise.all([
    db.customer.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }] }),
    db.load.groupBy({ by: ["customerId"], where: { status: { not: "CANCELLED" } }, _sum: { rateCents: true, extrasCents: true }, _count: true }),
    db.invoice.groupBy({ by: ["customerId"], where: { status: "UNPAID" }, _sum: { balanceCents: true } }),
    db.company.findFirst({ select: { defaultPaymentTerms: true } }),
  ]);
  return (
    <CustomersView
      canEdit={can(user.role, "customers:edit")}
      defaultTerms={company?.defaultPaymentTerms ?? 30}
      customers={customers.map((c) => {
        const r = revenue.find((x) => x.customerId === c.id);
        return {
          ...c,
          // Total revenue is calculated from the loads (rate + extra pay).
          revenueCents: (r?._sum.rateCents ?? 0) + (r?._sum.extrasCents ?? 0),
          loadCount: r?._count ?? 0,
          balanceCents: balances.find((x) => x.customerId === c.id)?._sum.balanceCents ?? 0,
        };
      })}
    />
  );
}
