"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { CheckCircle2, Loader2, Plus, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import type { Role, Task, TaskReminder } from "@prisma/client";
import { PageHeader, StatCard, TableCard, Td, Th } from "@/components/common/page-header";
import { Field, TextArea, TextInput } from "@/components/common/form";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import { useForm } from "@/components/common/use-form";
import { ExpiryText } from "@/components/common/status";
import { closeTask, createTask, refreshTasks, type TaskInput } from "@/app/actions/tasks";
import { daysUntil, fmtDateTime, fmtDay, todayInCompanyTz } from "@/lib/dates";
import { ROLE_LABEL } from "@/lib/permissions";
import { cn } from "@/lib/utils";

type Row = Task & { reminders: TaskReminder[] };
type View = "mine" | "all" | "overdue" | "week" | "planned" | "done";

export function TasksView({ tasks, users, me }: { tasks: Row[]; users: { id: string; name: string; role: Role }[]; me: string }) {
  const [view, setView] = useState<View>("mine");
  const [adding, setAdding] = useState(false);
  const [closing, setClosing] = useState<Row | null>(null);
  const [pending, start] = useTransition();
  const open = tasks.filter((t) => t.status === "OPEN");
  const days = (t: Row) => (t.dueDate ? daysUntil(t.dueDate) : null);
  const groups: Record<View, Row[]> = {
    mine: open.filter((t) => t.assigneeIds.includes(me)),
    all: open,
    overdue: open.filter((t) => (days(t) ?? 0) < 0 || t.dueDate == null),
    week: open.filter((t) => { const d = days(t); return d != null && d >= 0 && d <= 7; }),
    planned: tasks.filter((t) => t.status === "PLANNED"),
    done: tasks.filter((t) => t.status === "DONE" || t.status === "CANCELLED"),
  };
  const rows = groups[view];
  const name = (id: string) => users.find((u) => u.id === id)?.name ?? "—";
  const labels: [View, string][] = [["mine", "Mine"], ["all", "All open"], ["overdue", "Overdue / missing"], ["week", "Due this week"], ["planned", "Planned"], ["done", "Closed (30 days)"]];

  return (
    <>
      <PageHeader
        title="Tasks"
        meta={["Papers to renew before they expire", "Reminders at 60, 30, 14 and 7 days, on the day, and every day after"]}
        actions={
          <>
            <Button variant="outline" className="h-11 gap-2" disabled={pending} onClick={() => start(async () => { const r = await refreshTasks(); if (r.ok) toast.success(r.message); else toast.error(r.error); })}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Check now
            </Button>
            <Button className="h-11 gap-2" onClick={() => setAdding(true)}><Plus className="size-4" /> New task</Button>
          </>
        }
      />
      <div className="mb-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="My open tasks" value={groups.mine.length} />
        <StatCard label="Overdue or missing" value={groups.overdue.length} valueClass={groups.overdue.length ? "text-red-600" : ""} />
        <StatCard label="Due this week" value={groups.week.length} valueClass={groups.week.length ? "text-orange-600" : ""} />
        <StatCard label="Planned (next renewals)" value={groups.planned.length} />
      </div>
      <div className="mb-4 flex h-11 w-fit max-w-full items-center overflow-x-auto rounded-lg border border-slate-200 bg-slate-100 p-1">
        {labels.map(([k, l]) => <button key={k} onClick={() => setView(k)} className={cn("h-full shrink-0 rounded-md px-4 text-sm whitespace-nowrap", view === k ? "bg-white font-medium shadow-sm" : "text-slate-600")}>{l} ({groups[k].length})</button>)}
      </div>
      <TableCard>
        <table className="w-full min-w-[950px]">
          <thead><tr><Th>Task</Th><Th>Area</Th><Th>Due</Th><Th>Assigned to</Th><Th>Last reminder</Th><Th className="text-right">Actions</Th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} className="py-12 text-center text-sm text-slate-400">Nothing here.</td></tr>}
            {rows.map((t) => {
              const d = days(t);
              return (
                <tr key={t.id} className="hover:bg-slate-50/60">
                  <Td>
                    <Link href={t.href} className="font-semibold text-slate-900 hover:underline">{t.title}</Link>
                    {t.closedNote && <p className="text-xs text-emerald-700">{t.closedNote}</p>}
                    {t.status === "PLANNED" && <p className="text-xs text-slate-500">Opens {fmtDay(t.startDate)}</p>}
                  </Td>
                  <Td className="text-slate-600">{t.area}</Td>
                  <Td>
                    {t.dueDate ? <><p className="font-mono text-sm">{fmtDay(t.dueDate)}</p><ExpiryText tone={d! < 0 ? "bad" : d! <= 30 ? "warn" : "ok"}>{d! < 0 ? `Expired ${-d!}d ago` : d === 0 ? "Today" : `In ${d}d`}</ExpiryText></> : <span className="text-xs text-red-600">Missing — upload it</span>}
                  </Td>
                  <Td className="text-sm">{t.assigneeIds.map(name).join(", ")}</Td>
                  <Td className="text-xs text-slate-500">{t.reminders[0] ? `${fmtDateTime(t.reminders[0].sentAt)}${t.reminders[0].emailed ? " · emailed" : ""}` : "—"}</Td>
                  <Td className="text-right">
                    {t.status === "OPEN" && (
                      <>
                        <Link href={t.href} className="mr-2 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white">Open</Link>
                        <button onClick={() => setClosing(t)} className="rounded-md px-2 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"><CheckCircle2 className="inline size-3.5" /> Close</button>
                      </>
                    )}
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableCard>
      {adding && <NewTask users={users} me={me} onClose={() => setAdding(false)} />}
      {closing && <CloseTask t={closing} onClose={() => setClosing(null)} />}
    </>
  );
}

function NewTask({ users, me, onClose }: { users: { id: string; name: string; role: Role }[]; me: string; onClose: () => void }) {
  const { bind, values, set, errors, pending, submit } = useForm<TaskInput>({ title: "", dueDate: todayInCompanyTz(), assigneeIds: [me], href: "", notes: "" });
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="New task" size="md" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={pending} onClick={() => submit(createTask, onClose)}>{pending && <Loader2 className="animate-spin" />} Create</Button></>}>
      <div className="grid gap-4">
        <Field label="Task" error={errors.title}><TextInput {...bind("title")} /></Field>
        <Field label="Due date" error={errors.dueDate}><TextInput type="date" {...bind("dueDate")} /></Field>
        <Field label="Assign to" error={errors.assigneeIds}>
          <div className="flex flex-wrap gap-2">
            {users.map((u) => {
              const on = values.assigneeIds.includes(u.id);
              return <button key={u.id} type="button" onClick={() => set("assigneeIds", on ? values.assigneeIds.filter((x) => x !== u.id) : [...values.assigneeIds, u.id])} className={cn("rounded-full border px-3 py-1 text-xs", on ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200")}>{u.name} · {ROLE_LABEL[u.role]}</button>;
            })}
          </div>
        </Field>
        <Field label="Notes"><TextArea {...bind("notes")} /></Field>
      </div>
    </Modal>
  );
}

function CloseTask({ t, onClose }: { t: Row; onClose: () => void }) {
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="Close task" description={t.title} size="md"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={pending} onClick={() => start(async () => { const r = await closeTask(t.id, note); if (r.ok) { toast.success(r.message); onClose(); } else toast.error(r.error); })}>{pending && <Loader2 className="animate-spin" />} Close task</Button></>}>
      {!t.sourceKey.startsWith("manual-") && <p className="mb-3 rounded-md bg-sky-50 p-3 text-sm text-sky-900">The usual way to close this task is to <Link href={t.href} className="font-semibold underline">upload the new paper</Link> with its new date — the task then closes by itself and the next one is planned.</p>}
      <Field label="Note"><TextArea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why it's closed" /></Field>
    </Modal>
  );
}
