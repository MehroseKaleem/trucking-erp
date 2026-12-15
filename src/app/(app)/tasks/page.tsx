import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { syncTasks } from "@/lib/tasks";
import { TasksView } from "./tasks-view";

export const metadata = { title: "Tasks · Trucking ERP" };

export default async function TasksPage() {
  const user = await requireUser("tasks:view");
  await syncTasks({ sendReminders: true }).catch((e) => console.error("task sync", e));
  const [tasks, users] = await Promise.all([
    db.task.findMany({ where: { OR: [{ status: { in: ["OPEN", "PLANNED"] } }, { closedAt: { gte: new Date(Date.now() - 30 * 86400000) } }] }, orderBy: [{ dueDate: { sort: "asc", nulls: "first" } }], include: { reminders: { orderBy: { sentAt: "desc" }, take: 1 } } }),
    db.user.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, role: true } }),
  ]);
  return <TasksView tasks={tasks} users={users} me={user.id} />;
}
