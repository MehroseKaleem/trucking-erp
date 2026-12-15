"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Database, Download, Eye, EyeOff, KeyRound, Loader2, Plus, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import type { ListItem, Role } from "@prisma/client";
import { NativeSelect } from "@/components/common/form";
import { OwnersEditor } from "@/components/common/owners-editor";
import { addListItem, saveTaskAssignments, updateListItem } from "@/app/actions/settings";
import { LIST_KINDS, type ListKind } from "@/lib/list-kinds";
import { ROLE_LABEL } from "@/lib/permissions";
import { ASSIGN_AREA_LABEL, type AssignArea, type Assignments } from "@/lib/task-areas";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/common/page-header";
import { Field, TextInput } from "@/components/common/form";
import { Button } from "@/components/ui/button";
import { useForm } from "@/components/common/use-form";
import { saveCompany, type CompanyInput } from "@/app/actions/settings";
import { formatNumber } from "@/lib/money";

type Counts = { loads: number; drivers: number; trucks: number; invoices: number; settlements: number; audit: number; documents: number };

function Card({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6">
      <h2 className="text-lg font-bold text-slate-900">{title}</h2>
      {sub && <p className="mt-0.5 text-sm text-slate-500">{sub}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

export function SettingsView({
  company, timeZone, demoPersonas, impersonating, counts, listRows, users, assignments, owners, companyShares, emailReady, platformAdmin,
}: {
  platformAdmin?: boolean;
  company: CompanyInput; timeZone: string; demoPersonas: boolean; impersonating: boolean; counts: Counts;
  listRows: ListItem[]; users: { id: string; name: string; role: Role }[]; assignments: Assignments;
  owners: { id: string; name: string }[]; companyShares: { ownerId: string; bps: number; category: string | null }[]; emailReady: boolean;
}) {
  const { values: v, set, bind, errors, pending, submit } = useForm<CompanyInput>(company);
  const mph = Number(v.hosPlanningMph) || 55;
  const max = Number(v.hosMaxHours) || 11;
  const [tab, setTab] = useState<"company" | "lists" | "tasks" | "owners" | "data">("company");
  const tabs = [["company", "Company & rules"], ["lists", "Lists"], ["tasks", "Tasks & reminders"], ["owners", "Company ownership"], ["data", "Data & security"]] as const;

  return (
    <>
      <PageHeader title="Settings" meta={["Admin (Owner) only", "Company, rules, lists, reminders"]} />
      <div className="mb-6 flex h-11 w-fit max-w-full items-center overflow-x-auto rounded-lg border border-slate-200 bg-slate-100 p-1">
        {tabs.map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={cn("h-full shrink-0 rounded-md px-4 text-sm whitespace-nowrap", tab === k ? "bg-white font-medium text-slate-900 shadow-sm" : "text-slate-600")}>{l}</button>)}
      </div>
      {tab === "lists" && <ListsEditor rows={listRows} />}
      {tab === "tasks" && <TaskSettings users={users} assignments={assignments} emailReady={emailReady} bind={bind} errors={errors} pending={pending} save={() => submit(saveCompany)} />}
      {tab === "owners" && (
        <Card title="Company ownership %" sub="Costs with no truck (office, software, company insurance, UCR) are divided between the owners by these percentages. If none are set, they stay with the business as a whole.">
          <OwnersEditor scope="COMPANY" owners={owners} current={companyShares} canEdit />
        </Card>
      )}

      <div className={cn("grid gap-6 xl:grid-cols-[1.4fr_1fr]", tab !== "company" && tab !== "data" && "hidden")}>
        <div className="space-y-6">
          <Card title="Company Profile" sub="Printed on invoices and settlement statements">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Legal Company Name" required error={errors.name} className="sm:col-span-2"><TextInput {...bind("name")} /></Field>
              <Field label="USDOT Number" required error={errors.dotNumber}><TextInput inputMode="numeric" className="font-mono" {...bind("dotNumber")} /></Field>
              <Field label="MC Number" error={errors.mcNumber}><TextInput inputMode="numeric" className="font-mono" {...bind("mcNumber")} /></Field>
              <Field label="Address" error={errors.address} className="sm:col-span-2"><TextInput {...bind("address")} /></Field>
              <Field label="Phone" error={errors.phone}><TextInput {...bind("phone")} /></Field>
              <Field label="Billing Email" error={errors.email}><TextInput type="email" {...bind("email")} /></Field>
              <Field label="Default Customer Payment Terms (days)" error={errors.defaultPaymentTerms} hint="Pre-filled when adding a broker or shipper">
                <TextInput inputMode="numeric" className="font-mono" {...bind("defaultPaymentTerms")} />
              </Field>
              <Field label="Time Zone" hint="Set by NEXT_PUBLIC_COMPANY_TZ on the server">
                <TextInput value={timeZone} disabled />
              </Field>
            </div>
          </Card>

          <Card title="Expired papers when dispatching" sub="When a driver, truck or trailer has an expired paper (CDL, medical card, inspection, registration …)">
            <div className="grid gap-3 sm:grid-cols-2">
              {(["WARN", "BLOCK"] as const).map((p) => (
                <label key={p} className={cn("flex cursor-pointer gap-3 rounded-lg border p-3 text-sm", v.expiredPaperPolicy === p ? "border-slate-900 bg-slate-50" : "border-slate-200")}>
                  <input type="radio" name="policy" checked={v.expiredPaperPolicy === p} onChange={() => set("expiredPaperPolicy", p)} className="mt-0.5 size-4" />
                  <span><b>{p === "WARN" ? "Warn only" : "Block"}</b><br />{p === "WARN" ? "Show a warning; the dispatcher can still assign." : "The dispatcher can't assign until the new paper is uploaded."}</span>
                </label>
              ))}
            </div>
          </Card>

          <Card title="Hours-of-service (HOS) clock" sub="Premier does not use it. When off, every HOS clock, number and warning is hidden.">
            <label className="flex items-center gap-3 text-sm">
              <input type="checkbox" className="size-5" checked={!!v.hosEnabled} onChange={(e) => set("hosEnabled", e.target.checked)} />
              <span><b>HOS clock {v.hosEnabled ? "ON" : "OFF"}</b> — {v.hosEnabled ? "drivers show “hours left” and dispatch warns when a trip needs more hours." : "hidden on Drivers, the Driver portal, dispatching and the driver record."}</span>
            </label>
            {v.hosEnabled && (
              <>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <Field label="Planning Speed (mph)" error={errors.hosPlanningMph}><TextInput inputMode="numeric" className="font-mono" {...bind("hosPlanningMph")} /></Field>
                  <Field label="Max Driving Hours per Shift" error={errors.hosMaxHours}><TextInput inputMode="numeric" className="font-mono" {...bind("hosMaxHours")} /></Field>
                </div>
                <p className="mt-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
                  Warn when a driver&apos;s hours left are below the smaller of <b>{max} hours</b> or <b>miles ÷ {mph}</b>. Example: a 500-mile load needs {Math.min(max, 500 / mph).toFixed(1)} hrs. A warning only.
                </p>
              </>
            )}
          </Card>

          <Card title="Pay schedule" sub="Pay week = Monday–Sunday of the pickup date">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Drivers paid … days after the week ends" error={errors.driverPayLagDays} hint="10 = the Wednesday 10 days after (one week behind)"><TextInput inputMode="numeric" className="font-mono" {...bind("driverPayLagDays")} /></Field>
              <Field label="Dispatchers paid … days after the week ends" error={errors.dispatcherPayLagDays} hint="3 = the next Wednesday"><TextInput inputMode="numeric" className="font-mono" {...bind("dispatcherPayLagDays")} /></Field>
              <Field label="Lowest allowed driver pay %" error={errors.minPayPct}><TextInput inputMode="decimal" className="font-mono" {...bind("minPayPct")} /></Field>
              <Field label="Highest allowed driver pay %" error={errors.maxPayPct}><TextInput inputMode="decimal" className="font-mono" {...bind("maxPayPct")} /></Field>
            </div>
            <p className="mt-3 text-xs text-slate-500">Monthly contractors are paid once a month. Pay dates for each week can be changed on Pay Periods.</p>
          </Card>

          <div className="flex justify-end">
            <Button className="h-11 px-6" disabled={pending} onClick={() => submit(saveCompany)}>
              {pending && <Loader2 className="animate-spin" />} Save Settings
            </Button>
          </div>
        </div>

        <div className={cn("space-y-6", tab === "company" && "hidden xl:block")}>
          <Card title="Data Backup" sub="Full export of every table as JSON">
            <ul className="mb-4 grid grid-cols-2 gap-2 text-sm text-slate-600">
              <li>Loads: <b className="font-mono">{formatNumber(counts.loads)}</b></li>
              <li>Drivers: <b className="font-mono">{formatNumber(counts.drivers)}</b></li>
              <li>Trucks: <b className="font-mono">{formatNumber(counts.trucks)}</b></li>
              <li>Invoices: <b className="font-mono">{formatNumber(counts.invoices)}</b></li>
              <li>Settlements: <b className="font-mono">{formatNumber(counts.settlements)}</b></li>
              <li>Documents: <b className="font-mono">{formatNumber(counts.documents)}</b></li>
              <li className="col-span-2">Audit log entries: <b className="font-mono">{formatNumber(counts.audit)}</b></li>
            </ul>
            {impersonating ? (
              <p className="text-sm text-orange-700">Switch back to your own Owner account to download a backup.</p>
            ) : (
              <a href="/api/backup" className="inline-flex h-10 items-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-700">
                <Download className="size-4" /> Download Backup Now
              </a>
            )}
            <p className="mt-4 flex gap-2 text-xs text-slate-500">
              <Database className="size-4 shrink-0" />
              <span>
                For automatic daily backups, schedule <code className="rounded bg-slate-100 px-1">npm run db:backup</code> (keeps 30 days). The file includes password hashes, so store it securely.
                Uploaded document files live in the <code className="rounded bg-slate-100 px-1">uploads</code> folder; back it up too.
              </span>
            </p>
          </Card>

          <Card title="Security">
            <div className="space-y-3 text-sm text-slate-700">
              <Link href="/users" className="flex items-center gap-2 font-medium text-slate-900 hover:underline"><ShieldAlert className="size-4" /> Manage users, roles and passwords →</Link>
              <Link href="/account" className="flex items-center gap-2 font-medium text-slate-900 hover:underline"><KeyRound className="size-4" /> Change my password →</Link>
              {platformAdmin && <Link href="/companies" className="flex items-center gap-2 font-medium text-slate-900 hover:underline"><Database className="size-4" /> Companies (more than one company, data kept apart) →</Link>}
              <p className={demoPersonas ? "rounded-lg bg-orange-50 p-3 text-orange-800" : "rounded-lg bg-emerald-50 p-3 text-emerald-800"}>
                Demo persona switching is <b>{demoPersonas ? "ON" : "OFF"}</b>.{" "}
                {demoPersonas ? "Owners can view the app as any user. Set ENABLE_DEMO_PERSONAS=\"false\" before going live." : "Users only ever see their own account."}
              </p>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

function ListsEditor({ rows }: { rows: ListItem[] }) {
  const [kind, setKind] = useState<ListKind>("TRUCK_TYPE");
  const [name, setName] = useState("");
  const [pending, start] = useTransition();
  const run = (p: Promise<{ ok: boolean; message?: string; error?: string }>) => start(async () => { const r = await p; if (r.ok) toast.success(r.message); else toast.error(r.error); });
  const items = rows.filter((r) => r.kind === kind);
  return (
    <Card title="Lists the office can change" sub="Add or rename items without the developer. Hidden items stay on old records.">
      <div className="grid gap-6 md:grid-cols-[240px_1fr]">
        <ul className="space-y-1">
          {(Object.keys(LIST_KINDS) as ListKind[]).map((k) => (
            <li key={k}><button onClick={() => setKind(k)} className={cn("w-full rounded-md px-3 py-2 text-left text-sm", kind === k ? "bg-slate-900 text-white" : "hover:bg-slate-100")}>{LIST_KINDS[k]} <span className="opacity-60">({rows.filter((r) => r.kind === k && r.active).length})</span></button></li>
          ))}
        </ul>
        <div>
          <div className="mb-3 flex gap-2">
            <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder={`New item for “${LIST_KINDS[kind]}”`} onKeyDown={(e) => { if (e.key === "Enter" && name.trim()) { run(addListItem(kind, name)); setName(""); } }} />
            <Button disabled={pending || !name.trim()} onClick={() => { run(addListItem(kind, name)); setName(""); }} className="gap-1.5"><Plus className="size-4" /> Add</Button>
          </div>
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {items.map((r, i) => <ListRow key={r.id} r={r} first={i === 0} last={i === items.length - 1} run={run} pending={pending} />)}
          </ul>
        </div>
      </div>
    </Card>
  );
}

function ListRow({ r, first, last, run, pending }: { r: ListItem; first: boolean; last: boolean; run: (p: Promise<{ ok: boolean; message?: string; error?: string }>) => void; pending: boolean }) {
  const [label, setLabel] = useState(r.label);
  return (
    <li className={cn("flex items-center gap-2 px-3 py-2 text-sm", !r.active && "opacity-50")}>
      <input value={label} onChange={(e) => setLabel(e.target.value)} onBlur={() => label.trim() && label !== r.label && run(updateListItem(r.id, { label }))} className="min-w-0 flex-1 rounded border border-transparent px-2 py-1 hover:border-slate-200 focus:border-slate-400" />
      {r.system && <span className="text-[10px] text-slate-400 uppercase">built-in</span>}
      <button disabled={pending || first} onClick={() => run(updateListItem(r.id, { move: -1 }))} className="rounded p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-30" aria-label="Move up"><ArrowUp className="size-3.5" /></button>
      <button disabled={pending || last} onClick={() => run(updateListItem(r.id, { move: 1 }))} className="rounded p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-30" aria-label="Move down"><ArrowDown className="size-3.5" /></button>
      <button disabled={pending} onClick={() => run(updateListItem(r.id, { active: !r.active }))} className="rounded p-1 text-slate-400 hover:bg-slate-100" title={r.active ? "Hide from pick-lists" : "Show again"}>{r.active ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}</button>
    </li>
  );
}

function TaskSettings({
  users, assignments, emailReady, bind, errors, pending, save,
}: {
  users: { id: string; name: string; role: Role }[]; assignments: Assignments; emailReady: boolean;
  bind: ReturnType<typeof useForm<CompanyInput>>["bind"]; errors: Record<string, string>; pending: boolean; save: () => void;
}) {
  const [a, setA] = useState<Assignments>(assignments);
  const [busy, start] = useTransition();
  const roles: Role[] = ["OWNER", "FLEET", "ACCOUNTANT", "DISPATCHER"];
  const toggle = (area: AssignArea, v: string) => setA((p) => ({ ...p, [area]: p[area].includes(v) ? p[area].filter((x) => x !== v) : [...p[area], v] }));
  return (
    <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
      <Card title="Who gets expiration tasks" sub="A task is created 60 days before a paper expires and assigned to these people. Uploading the new paper closes it and plans the next one.">
        <div className="space-y-4">
          {(Object.keys(ASSIGN_AREA_LABEL) as AssignArea[]).map((area) => (
            <div key={area} className="rounded-lg border border-slate-200 p-3">
              <p className="mb-2 text-sm font-semibold">{ASSIGN_AREA_LABEL[area]}</p>
              <div className="flex flex-wrap gap-2 text-sm">
                {area === "driverMedical" || area === "driverOther" ? (
                  <Chip on={a[area].includes("DRIVER")} onClick={() => toggle(area, "DRIVER")}>The driver</Chip>
                ) : null}
                {roles.map((r) => <Chip key={r} on={a[area].includes(r)} onClick={() => toggle(area, r)}>Every {ROLE_LABEL[r]}</Chip>)}
                <NativeSelect className="h-8 w-56 text-xs" value="" onChange={(e) => e.target.value && toggle(area, `user:${e.target.value}`)}>
                  <option value="">+ a specific person…</option>
                  {users.map((u) => <option key={u.id} value={u.id}>{u.name} ({ROLE_LABEL[u.role]})</option>)}
                </NativeSelect>
                {a[area].filter((x) => x.startsWith("user:")).map((x) => <Chip key={x} on onClick={() => toggle(area, x)}>{users.find((u) => `user:${u.id}` === x)?.name ?? "?"} ✕</Chip>)}
              </div>
            </div>
          ))}
          <div className="flex justify-end"><Button disabled={busy} onClick={() => start(async () => { const r = await saveTaskAssignments(a); if (r.ok) toast.success(r.message); else toast.error(r.error); })}>{busy && <Loader2 className="animate-spin" />} Save assignments</Button></div>
        </div>
      </Card>
      <Card title="Reminders" sub="In the app (bell) and by email">
        <Field label="Days before expiry" error={errors.reminderDays} hint="Also on the expiration day (0) and every day after."><TextInput className="font-mono" {...bind("reminderDays")} /></Field>
        <p className={cn("mt-4 rounded-lg p-3 text-sm", emailReady ? "bg-emerald-50 text-emerald-800" : "bg-orange-50 text-orange-800")}>
          Email is <b>{emailReady ? "on" : "not set up yet"}</b>. {emailReady ? "Reminders are emailed to each person's sign-in email." : "Set RESEND_API_KEY and EMAIL_FROM on the server to send emails. Reminders still show in the app."}
        </p>
        <div className="mt-4 flex justify-end"><Button disabled={pending} onClick={save}>{pending && <Loader2 className="animate-spin" />} Save</Button></div>
      </Card>
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button onClick={onClick} className={cn("rounded-full border px-3 py-1 text-xs", on ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 text-slate-600 hover:bg-slate-50")}>{children}</button>;
}
