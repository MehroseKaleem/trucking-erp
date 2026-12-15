"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { AuthError, getCurrentUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { fromDateInput, todayInCompanyTz } from "@/lib/dates";
import { type ActionResult, RuleError, dateStr, fail, invalid, revalidateAll } from "@/lib/action-utils";

const schema = z.object({
  title: z.string().trim().min(3, "Describe the task").max(200),
  dueDate: dateStr("Due date"),
  assigneeIds: z.array(z.string()).min(1, "Assign it to someone"),
  href: z.string().trim().max(300).optional(),
  notes: z.string().trim().max(1000).optional(),
});
export type TaskInput = z.input<typeof schema>;

export async function createTask(input: TaskInput): Promise<ActionResult> {
  try {
    const user = await getCurrentUser();
    if (!user || !can(user.role, "tasks:view")) throw new AuthError("Your role can't create tasks.");
    const parsed = schema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    const id = `manual-${Date.now()}`;
    const t = await db.task.create({
      data: { sourceKey: id, dueKey: v.dueDate, title: v.title, area: "Manual", href: v.href || "/tasks", dueDate: fromDateInput(v.dueDate), startDate: fromDateInput(todayInCompanyTz()), status: "OPEN", assigneeIds: v.assigneeIds, notes: v.notes || null },
    });
    for (const uid of v.assigneeIds) if (uid !== user.id) await db.notification.create({ data: { userId: uid, title: `New task: ${v.title}`, body: `From ${user.name}`, href: "/tasks" } });
    await audit(db, { userId: user.id, action: "TASK_CREATED", entityType: "Task", entityId: t.id, summary: `Task “${v.title}” created` });
    revalidateAll();
    return { ok: true, message: "Task created." };
  } catch (e) {
    return fail(e);
  }
}

/** Close a task with a note. Paper tasks normally close by themselves when the new paper is uploaded. */
export async function closeTask(id: string, note: string): Promise<ActionResult> {
  try {
    const user = await getCurrentUser();
    if (!user) throw new AuthError("You are signed out.");
    const t = await db.task.findUniqueOrThrow({ where: { id } });
    if (!t.assigneeIds.includes(user.id) && user.role !== "OWNER") throw new AuthError("Only the people on this task (or the Owner) can close it.");
    if (!t.sourceKey.startsWith("manual-") && note.trim().length < 3) throw new RuleError("Upload the new paper to close this task, or write why you are closing it.");
    await db.task.update({ where: { id }, data: { status: "DONE", closedAt: new Date(), closedNote: note.trim() || "Done" } });
    await audit(db, { userId: user.id, action: "TASK_CLOSED", entityType: "Task", entityId: id, summary: `Task “${t.title}” closed: ${note || "done"}` });
    revalidateAll();
    return { ok: true, message: "Task closed." };
  } catch (e) {
    return fail(e);
  }
}

/** Run the expiration check now (also runs every day on its own). */
export async function refreshTasks(): Promise<ActionResult> {
  try {
    const user = await getCurrentUser();
    if (!user || !can(user.role, "tasks:view")) throw new AuthError("Not allowed.");
    const { syncTasks } = await import("@/lib/tasks");
    await syncTasks({ sendReminders: true, force: true });
    revalidateAll();
    return { ok: true, message: "Tasks and reminders are up to date." };
  } catch (e) {
    return fail(e);
  }
}
