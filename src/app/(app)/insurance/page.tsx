import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { todayInCompanyTz } from "@/lib/dates";
import { loadShares, sharesOn, splitAmount } from "@/lib/owners";
import { policyMonthSplit } from "@/lib/recurring";
import { InsuranceView } from "./insurance-view";

export const metadata = { title: "Insurance Policies · Trucking ERP" };

export default async function InsurancePage() {
  const user = await requireUser("policies:view");
  const [policies, trucks, trailers, owners, shares] = await Promise.all([
    db.insurancePolicy.findMany({ orderBy: [{ active: "desc" }, { endDate: "asc" }], include: { units: { include: { truck: { select: { unitNumber: true } }, trailer: { select: { unitNumber: true } } } } } }),
    db.truck.findMany({ orderBy: { unitNumber: "asc" }, select: { id: true, unitNumber: true } }),
    db.trailer.findMany({ orderBy: { unitNumber: "asc" }, select: { id: true, unitNumber: true } }),
    db.owner.findMany({ select: { id: true, name: true } }),
    loadShares(),
  ]);
  const month = todayInCompanyTz().slice(0, 7);
  return (
    <InsuranceView
      canEdit={can(user.role, "policies:edit")}
      trucks={trucks}
      trailers={trailers}
      month={month}
      policies={policies.map((p) => ({
        ...p,
        // This month: each unit's part, then each owner's part of that unit.
        thisMonth: policyMonthSplit(p, month).map((part) => {
          const sh = sharesOn(shares, part.truckId ? { scope: "TRUCK", id: part.truckId } : { scope: "TRAILER", id: part.trailerId }, "INSURANCE", `${month}-01`);
          const split = splitAmount(part.cents, sh);
          return { ...part, owners: [...split].map(([oid, cents]) => ({ name: owners.find((o) => o.id === oid)?.name ?? "No owner assigned", cents })) };
        }),
      }))}
    />
  );
}
