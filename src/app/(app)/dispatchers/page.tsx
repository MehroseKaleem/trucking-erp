import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { DispatchersView } from "./dispatchers-view";

export const metadata = { title: "Dispatchers · Trucking ERP" };

export default async function DispatchersPage() {
  const user = await requireUser("dispatchers:view");
  const [dispatchers, trucks] = await Promise.all([
    db.dispatcher.findMany({
      // A dispatcher only sees their own commission card; the Owner sees all.
      where: user.role === "OWNER" ? {} : { id: user.dispatcherId ?? "none" },
      orderBy: [{ active: "desc" }, { name: "asc" }],
      include: {
        trucks: { select: { id: true, unitNumber: true }, orderBy: { unitNumber: "asc" } },
        loads: { where: { status: { not: "CANCELLED" } }, select: { rateCents: true } },
      },
    }),
    db.truck.findMany({ orderBy: { unitNumber: "asc" }, select: { id: true, unitNumber: true, dispatcherId: true } }),
  ]);

  return (
    <DispatchersView
      canEdit={can(user.role, "dispatchers:edit")}
      trucks={trucks}
      dispatchers={dispatchers.map(({ loads, ...d }) => {
        const revenue = loads.reduce((s, l) => s + l.rateCents, 0);
        const commission = d.commissionType === "PERCENT_GROSS" ? Math.round((revenue * d.commissionRate) / 10000) : d.commissionRate * loads.length;
        return { ...d, loadsBooked: loads.length, revenueCents: revenue, commissionCents: commission };
      })}
    />
  );
}
