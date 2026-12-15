import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { can, homeFor } from "@/lib/permissions";
import { db } from "@/lib/db";
import { getCompanyPaySchedule } from "@/lib/pay-periods";
import { SettlementsView } from "./settlements-view";

export const metadata = { title: "Pay Statements · Trucking ERP" };

export default async function SettlementsPage() {
  const user = await requireUser();
  const full = can(user.role, "settlements:view");
  // A dispatcher sees and prepares only their own dispatcher settlement.
  const own = !full && can(user.role, "settlements:own") && user.dispatcherId;
  if (!full && !own) redirect(`${homeFor(user.role)}?denied=1`);
  const stWhere = full ? {} : { dispatcherId: user.dispatcherId! };

  const [settlements, statements, drivers, dispatchers, team, customers, periods, schedule] = await Promise.all([
    full
      ? db.settlement.findMany({
          where: { OR: [{ status: "DUE" }, { status: "PAID", statementId: null }] },
          orderBy: [{ status: "asc" }, { createdAt: "desc" }],
          include: {
            load: { select: { loadNumber: true, deliveredAt: true, pickupDate: true, rateCents: true, extrasCents: true, stops: { select: { city: true, state: true }, orderBy: { sequence: "asc" } } } },
            driver: { select: { id: true, name: true } },
            statement: { select: { number: true, status: true } },
          },
        })
      : [],
    db.payStatement.findMany({
      where: stWhere,
      orderBy: [{ payDate: "desc" }, { createdAt: "desc" }],
      include: {
        driver: { select: { name: true, taxId: true } }, dispatcher: { select: { name: true, taxId: true } }, teamMember: { select: { name: true, taxId: true } },
        lines: { orderBy: { sortOrder: "asc" } },
      },
    }),
    // People who have left are still listed so their final payment can be made.
    full ? db.driver.findMany({ where: { OR: [{ active: true }, { employmentStatus: { not: "ACTIVE" } }] }, orderBy: { name: "asc" }, select: { id: true, name: true, employmentStatus: true } }) : [],
    db.dispatcher.findMany({ where: full ? { OR: [{ active: true }, { employmentStatus: { not: "ACTIVE" } }] } : { id: user.dispatcherId! }, orderBy: { name: "asc" }, select: { id: true, name: true, employmentStatus: true } }),
    full ? db.teamMember.findMany({ where: { OR: [{ active: true }, { employmentStatus: { not: "ACTIVE" } }] }, orderBy: { name: "asc" }, select: { id: true, name: true, payType: true, payAmountCents: true, employmentStatus: true } }) : [],
    full ? db.customer.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [],
    db.payPeriod.findMany({ orderBy: { weekStart: "asc" } }),
    getCompanyPaySchedule(),
  ]);

  return (
    <SettlementsView
      settlements={settlements.map((s) => ({
        ...s,
        lane: s.load && s.load.stops.length ? `${s.load.stops[0].city}, ${s.load.stops[0].state} → ${s.load.stops[s.load.stops.length - 1].city}, ${s.load.stops[s.load.stops.length - 1].state}` : null,
      }))}
      statements={statements.map((s) => ({
        ...s,
        payeeName: s.driver?.name ?? s.dispatcher?.name ?? s.teamMember?.name ?? "—",
        taxId: can(user.role, "settlements:pay") ? (s.driver?.taxId ?? s.dispatcher?.taxId ?? s.teamMember?.taxId ?? null) : null,
        lines: s.lines.map((l) => ({ ...l, quantity: l.quantity != null ? Number(l.quantity) : null })),
      }))}
      people={{ drivers, dispatchers, team }}
      customers={customers}
      periods={periods.map((p) => ({ weekStart: p.weekStart.toISOString().slice(0, 10), payDate: p.payDate.toISOString().slice(0, 10), dispatcherPayDate: p.dispatcherPayDate.toISOString().slice(0, 10) }))}
      schedule={schedule}
      perms={{ pay: can(user.role, "settlements:pay"), create: can(user.role, "settlements:create"), ownDispatcherId: own ? user.dispatcherId : null }}
    />
  );
}
