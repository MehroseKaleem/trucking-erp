import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { UsersView } from "./users-view";

export const metadata = { title: "Users & Roles · Trucking ERP" };

export default async function UsersPage() {
  const me = await requireUser("users:manage");
  const [users, drivers, dispatchers] = await Promise.all([
    db.user.findMany({
      orderBy: [{ active: "desc" }, { role: "asc" }, { name: "asc" }],
      select: {
        id: true, name: true, email: true, role: true, active: true, lastLoginAt: true, driverId: true, dispatcherId: true,
        driver: { select: { name: true } }, dispatcher: { select: { name: true } },
      },
    }),
    db.driver.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, email: true, user: { select: { id: true } } } }),
    db.dispatcher.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, email: true, user: { select: { id: true } } } }),
  ]);
  return <UsersView meId={me.id} users={users} drivers={drivers} dispatchers={dispatchers} />;
}
