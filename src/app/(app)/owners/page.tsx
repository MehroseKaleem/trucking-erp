import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { todayInCompanyTz } from "@/lib/dates";
import { getOwnerPnl } from "@/lib/reports";
import { OwnersView } from "./owners-view";

export const metadata = { title: "Owners & Owner P&L · Trucking ERP" };

export default async function OwnersPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const user = await requireUser("owners:view");
  const sp = await searchParams;
  const month = sp.month && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : todayInCompanyTz().slice(0, 7);
  const last = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const [owners, shares, trucks, trailers, pnl] = await Promise.all([
    db.owner.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }] }),
    db.ownerShare.findMany({ orderBy: { effectiveFrom: "desc" } }),
    db.truck.findMany({ orderBy: { unitNumber: "asc" }, select: { id: true, unitNumber: true } }),
    db.trailer.findMany({ orderBy: { unitNumber: "asc" }, select: { id: true, unitNumber: true } }),
    getOwnerPnl({ from: `${month}-01`, to: last }),
  ]);
  return (
    <OwnersView
      month={month}
      owners={owners}
      shares={shares.map((s) => ({ ...s, effectiveFrom: s.effectiveFrom.toISOString().slice(0, 10), effectiveTo: s.effectiveTo?.toISOString().slice(0, 10) ?? null }))}
      trucks={trucks}
      trailers={trailers}
      pnl={{ owners: pnl.allOwners, rows: pnl.rows, revenue: pnl.revenue, costs: pnl.costs, net: pnl.net, netByOwner: pnl.netByOwner }}
      canEdit={can(user.role, "owners:edit")}
    />
  );
}
