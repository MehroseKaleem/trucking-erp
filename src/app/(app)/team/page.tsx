import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { TeamView } from "./team-view";

export const metadata = { title: "Team Members · Trucking ERP" };

export default async function TeamPage() {
  const user = await requireUser("team:view");
  const [team, drivers, dispatchers, users] = await Promise.all([
    db.teamMember.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }] }),
    db.driver.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }], select: { id: true, name: true, phone: true, email: true, active: true, employmentStatus: true, payMethod: true, payRate: true, hireDate: true, truck: { select: { unitNumber: true } } } }),
    db.dispatcher.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }], select: { id: true, name: true, phone: true, email: true, active: true, employmentStatus: true, commissionRate: true, commissionType: true, startDate: true } }),
    db.user.findMany({ select: { id: true, email: true, role: true, active: true, driverId: true, dispatcherId: true } }),
  ]);
  return <TeamView team={team} drivers={drivers} dispatchers={dispatchers} users={users} canEdit={can(user.role, "team:edit")} canAccess={can(user.role, "users:manage")} />;
}
