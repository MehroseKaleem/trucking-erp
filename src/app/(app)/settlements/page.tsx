import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { SettlementsView } from "./settlements-view";

export const metadata = { title: "Driver Settlements · Trucking ERP" };

export default async function SettlementsPage() {
  const user = await requireUser("settlements:view");
  const [settlements, statements, drivers] = await Promise.all([
    db.settlement.findMany({
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      include: {
        load: { select: { loadNumber: true, deliveredAt: true, stops: { select: { city: true, state: true }, orderBy: { sequence: "asc" } } } },
        driver: { select: { id: true, name: true, taxClass: true } },
        statement: { select: { number: true, status: true } },
        paidBy: { select: { name: true } },
      },
    }),
    db.payStatement.findMany({
      orderBy: { number: "desc" },
      include: { driver: { select: { name: true, taxClass: true } }, _count: { select: { settlements: true } } },
    }),
    db.driver.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, taxClass: true, payMethod: true } }),
  ]);

  return (
    <SettlementsView
      settlements={settlements.map((s) => ({
        ...s,
        lane: s.load && s.load.stops.length ? `${s.load.stops[0].city}, ${s.load.stops[0].state} → ${s.load.stops[s.load.stops.length - 1].city}, ${s.load.stops[s.load.stops.length - 1].state}` : null,
      }))}
      statements={statements}
      drivers={drivers}
      perms={{ pay: can(user.role, "settlements:pay"), create: can(user.role, "settlements:create") }}
    />
  );
}
