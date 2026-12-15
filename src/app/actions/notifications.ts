"use server";

import { db } from "@/lib/db";
import { AuthError, getCurrentUser } from "@/lib/auth";

export type NotificationRow = { id: string; title: string; body: string | null; href: string | null; readAt: string | null; createdAt: string };

export async function myNotifications(): Promise<{ rows: NotificationRow[]; unread: number }> {
  const user = await getCurrentUser();
  if (!user) throw new AuthError("You are signed out.");
  const [rows, unread] = await Promise.all([
    db.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 30 }),
    db.notification.count({ where: { userId: user.id, readAt: null } }),
  ]);
  return { rows: rows.map((r) => ({ id: r.id, title: r.title, body: r.body, href: r.href, readAt: r.readAt?.toISOString() ?? null, createdAt: r.createdAt.toISOString() })), unread };
}

export async function markNotificationsRead(ids?: string[]) {
  const user = await getCurrentUser();
  if (!user) throw new AuthError("You are signed out.");
  await db.notification.updateMany({ where: { userId: user.id, readAt: null, ...(ids ? { id: { in: ids } } : {}) }, data: { readAt: new Date() } });
}
