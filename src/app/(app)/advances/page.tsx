import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { AdvancesView } from "./advances-view";

export const metadata = { title: "Advances & Reimbursements · Trucking ERP" };

export default async function AdvancesPage() {
  const user = await requireUser("advances:view");
  const [advances, drivers, dispatchers, team] = await Promise.all([
    db.advance.findMany({
      orderBy: { date: "desc" },
      include: {
        driver: { select: { name: true } }, dispatcher: { select: { name: true } }, teamMember: { select: { name: true } },
        lines: { include: { statement: { select: { number: true, status: true, payDate: true } } } },
      },
    }),
    db.driver.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.dispatcher.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.teamMember.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const users = await db.user.findMany({ select: { id: true, name: true } });
  return (
    <AdvancesView
      canEdit={can(user.role, "advances:edit")}
      people={{ drivers, dispatchers, team }}
      rows={advances.map((a) => {
        const repaid = a.lines.reduce((s, l) => s + Math.abs(l.amountCents), 0);
        return {
          ...a,
          personName: a.driver?.name ?? a.dispatcher?.name ?? a.teamMember?.name ?? "—",
          personId: a.driverId ?? a.dispatcherId ?? a.teamMemberId ?? "",
          enteredBy: users.find((u) => u.id === a.createdById)?.name ?? null,
          repaidCents: repaid,
          balanceCents: a.voided ? 0 : Math.max(0, a.amountCents - repaid),
          history: a.lines.map((l) => ({ id: l.id, amountCents: l.amountCents, statement: l.statement.number, status: l.statement.status, payDate: l.statement.payDate })),
        };
      })}
    />
  );
}
