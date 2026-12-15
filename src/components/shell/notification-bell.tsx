"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { markNotificationsRead, myNotifications, type NotificationRow } from "@/app/actions/notifications";
import { fmtDateTime } from "@/lib/dates";
import { cn } from "@/lib/utils";

/** In-app reminders (expiring papers, tasks). */
export function NotificationBell({ initialUnread, dark = true }: { initialUnread: number; dark?: boolean }) {
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(initialUnread);
  const [rows, setRows] = useState<NotificationRow[] | null>(null);

  useEffect(() => setUnread(initialUnread), [initialUnread]);
  useEffect(() => {
    if (!open) return;
    myNotifications().then((r) => { setRows(r.rows); setUnread(r.unread); }).catch(() => setRows([]));
  }, [open]);

  const readAll = async () => {
    await markNotificationsRead();
    setUnread(0);
    setRows((r) => r?.map((x) => ({ ...x, readAt: x.readAt ?? new Date().toISOString() })) ?? null);
  };

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        title="Reminders"
        className={cn("relative flex size-9 items-center justify-center rounded-lg border md:size-10", dark ? "border-white/10 text-slate-300 hover:bg-white/10 hover:text-white" : "border-slate-200 text-slate-600 hover:bg-slate-100")}
      >
        <Bell className="size-4" />
        {unread > 0 && <span className="absolute -top-1 -right-1 min-w-5 rounded-full bg-red-500 px-1 text-center text-[10px] leading-5 font-bold text-white">{unread > 99 ? "99+" : unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-[min(92vw,380px)] overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-2xl">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <p className="font-semibold">Reminders</p>
            <div className="flex gap-3 text-xs">
              <Link href="/tasks" onClick={() => setOpen(false)} className="font-semibold text-slate-700 hover:underline">All tasks</Link>
              {unread > 0 && <button onClick={readAll} className="font-semibold text-slate-500 hover:underline">Mark all read</button>}
            </div>
          </div>
          <ul className="max-h-[60dvh] divide-y divide-slate-100 overflow-y-auto">
            {rows === null && <li className="px-4 py-6 text-center text-sm text-slate-400">Loading…</li>}
            {rows?.length === 0 && <li className="px-4 py-6 text-center text-sm text-slate-400">No reminders.</li>}
            {rows?.map((r) => (
              <li key={r.id} className={cn("px-4 py-3 text-sm", !r.readAt && "bg-amber-50/60")}>
                <Link href={r.href ?? "/tasks"} onClick={() => { setOpen(false); markNotificationsRead([r.id]); }} className="block hover:underline">
                  <p className="font-medium">{r.title}</p>
                  {r.body && <p className="text-xs text-slate-500">{r.body}</p>}
                  <p className="mt-0.5 text-[11px] text-slate-400">{fmtDateTime(r.createdAt)}</p>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
