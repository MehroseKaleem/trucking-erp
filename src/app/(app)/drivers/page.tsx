import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { DQ_CATEGORY } from "@/lib/tasks";
import { DriversView } from "./drivers-view";

export const metadata = { title: "Drivers · Trucking ERP" };

export default async function DriversPage() {
  const user = await requireUser("drivers:view");
  // Dispatchers don't see driver pay — it is never sent to their browser.
  const showPay = can(user.role, "driverpay:view");
  const [drivers, trucks, dueSettlements, statements, looseAdjPaid, dqItems, dqDocs] = await Promise.all([
    db.driver.findMany({
      orderBy: [{ active: "desc" }, { name: "asc" }],
      include: {
        truck: { select: { id: true, unitNumber: true, make: true } },
        loads: { where: { status: { in: ["BOOKED", "AT_PICKUP", "IN_TRANSIT"] } }, select: { loadNumber: true, status: true }, take: 1 },
      },
    }),
    db.truck.findMany({ orderBy: { unitNumber: "asc" }, select: { id: true, unitNumber: true, make: true, status: true } }),
    showPay ? db.settlement.groupBy({ by: ["driverId"], where: { status: "DUE", statementId: null }, _sum: { netCents: true } }) : [],
    // The pay statement decides pay: every line on it (bonus, reimbursement, repayment) counts in "Paid".
    showPay ? db.payStatement.groupBy({ by: ["driverId", "status"], where: { payeeType: "DRIVER" }, _sum: { netCents: true } }) : [],
    // Older per-load payments made outside a statement.
    showPay ? db.settlement.groupBy({ by: ["driverId"], where: { status: "PAID", statementId: null }, _sum: { netCents: true } }) : [],
    db.listItem.findMany({ where: { kind: "DQ_ITEM", active: true }, orderBy: { sortOrder: "asc" } }),
    db.document.findMany({ where: { entityType: "Driver" }, select: { entityId: true, category: true, fileName: true } }),
  ]);

  const dqCats = dqItems.map((i) => DQ_CATEGORY[i.code] ?? i.label);
  const sumSt = (driverId: string, paid: boolean) =>
    statements.filter((s) => s.driverId === driverId && (paid ? s.status === "PAID" : s.status !== "PAID")).reduce((a, s) => a + (s._sum.netCents ?? 0), 0);

  return (
    <DriversView
      canEdit={can(user.role, "drivers:edit")}
      showPay={showPay}
      dqCategories={dqCats}
      trucks={trucks}
      drivers={drivers.map((d) => {
        const mine = dqDocs.filter((x) => x.entityId === d.id && x.fileName);
        const dqDone = dqCats.filter((c) => mine.some((m) => m.category === c)).length;
        return {
          ...d,
          payMethod: showPay ? d.payMethod : "PERCENT_GROSS",
          payRate: showPay ? d.payRate : 0,
          taxId: showPay ? d.taxId : null,
          hosHoursLeft: Number(d.hosHoursLeft),
          currentLoad: d.loads[0] ?? null,
          dqDone,
          netDueCents: showPay ? (dueSettlements.find((s) => s.driverId === d.id)?._sum.netCents ?? 0) + sumSt(d.id, false) : 0,
          netPaidCents: showPay ? sumSt(d.id, true) + (looseAdjPaid.find((s) => s.driverId === d.id)?._sum.netCents ?? 0) : 0,
        };
      })}
    />
  );
}
