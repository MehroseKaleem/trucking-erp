"use client";

import { useState } from "react";
import Link from "next/link";
import { KeyRound, Loader2, Pencil, Plus } from "lucide-react";
import type { Role, TeamMember } from "@prisma/client";
import { PageHeader, TableCard, Td, Th } from "@/components/common/page-header";
import { Field, NativeSelect, SearchInput, TextArea, TextInput } from "@/components/common/form";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import { useForm } from "@/components/common/use-form";
import { useLabel, useOptions } from "@/components/common/lists-context";
import { PapersPanel } from "@/components/common/papers-panel";
import { saveTeamMember, type TeamInput } from "@/app/actions/team";
import { fmtDay, toDateInput } from "@/lib/dates";
import { centsToDollarsInput, formatBps, formatMoney } from "@/lib/money";
import { ROLE_LABEL } from "@/lib/permissions";
import { cn } from "@/lib/utils";

type D = { id: string; name: string; phone: string; email: string | null; active: boolean; employmentStatus: string; payMethod: string; payRate: number; hireDate: Date | null; truck: { unitNumber: string } | null };
type P = { id: string; name: string; phone: string | null; email: string; active: boolean; employmentStatus: string; commissionRate: number; commissionType: string; startDate: Date | null };
type U = { id: string; email: string; role: Role; active: boolean; driverId: string | null; dispatcherId: string | null };
const KIND = { DRIVER: "Driver", DISPATCHER: "Dispatcher", CONTRACTOR: "Contractor", OFFICE: "Office", OWNER: "Owner", OTHER: "Other" } as const;

export function TeamView({ team, drivers, dispatchers, users, canEdit, canAccess }: { team: TeamMember[]; drivers: D[]; dispatchers: P[]; users: U[]; canEdit: boolean; canAccess: boolean }) {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [form, setForm] = useState<{ id: string | null; values: TeamInput } | null>(null);
  const label = useLabel();
  const rows = [
    ...drivers.map((d) => ({ id: d.id, kind: "DRIVER" as const, name: d.name, contact: [d.phone, d.email].filter(Boolean).join(" · "), pay: d.payMethod === "PERCENT_GROSS" ? `${formatBps(d.payRate)} of each load` : "per mile / flat", status: d.employmentStatus, active: d.active, start: d.hireDate, extra: d.truck ? `Usual truck Unit ${d.truck.unitNumber}` : "", href: `/drivers?open=${d.id}`, login: users.find((u) => u.driverId === d.id) })),
    ...dispatchers.map((d) => ({ id: d.id, kind: "DISPATCHER" as const, name: d.name, contact: [d.phone, d.email].filter(Boolean).join(" · "), pay: d.commissionType === "PERCENT_GROSS" ? `${formatBps(d.commissionRate)} of each load` : `${formatMoney(d.commissionRate)} per load`, status: d.employmentStatus, active: d.active, start: d.startDate, extra: "", href: "/dispatchers", login: users.find((u) => u.dispatcherId === d.id) })),
    ...team.map((t) => ({ id: t.id, kind: t.kind as keyof typeof KIND, name: t.name, contact: [t.phone, t.email].filter(Boolean).join(" · "), pay: `${label("PAY_TYPE", t.payType)}${t.payAmountCents ? ` · ${formatMoney(t.payAmountCents)}` : ""}`, status: t.employmentStatus, active: t.active, start: t.startDate, extra: t.workerType, href: "", login: users.find((u) => t.email && u.email.toLowerCase() === t.email.toLowerCase()), team: t })),
  ].filter((r) => (showArchived || r.active) && (!kind || r.kind === kind) && (!q || `${r.name} ${r.contact}`.toLowerCase().includes(q.toLowerCase())));

  const blank: TeamInput = { name: "", kind: "CONTRACTOR", phone: "", email: "", address: "", emergencyName: "", emergencyPhone: "", payType: "MONTHLY", payAmount: "", paymentMethod: "", taxId: "", startDate: "", workerType: "1099", notes: "", employmentStatus: "ACTIVE", endDate: "", active: true };
  const toForm = (t: TeamMember): TeamInput => ({ name: t.name, kind: t.kind as "CONTRACTOR", phone: t.phone ?? "", email: t.email ?? "", address: t.address ?? "", emergencyName: t.emergencyName ?? "", emergencyPhone: t.emergencyPhone ?? "", payType: t.payType, payAmount: centsToDollarsInput(t.payAmountCents), paymentMethod: t.paymentMethod ?? "", taxId: t.taxId ?? "", startDate: toDateInput(t.startDate), workerType: t.workerType, notes: t.notes ?? "", employmentStatus: t.employmentStatus as "ACTIVE", endDate: toDateInput(t.endDate), active: t.active });

  return (
    <>
      <PageHeader
        title="Team Members"
        meta={["Drivers, dispatchers, office, owners and contractors", "Everyone is a 1099 contractor"]}
        actions={<>
          {canAccess && <Link href="/users"><Button variant="outline" className="h-11 gap-2"><KeyRound className="size-4" /> Team access (sign-in &amp; roles)</Button></Link>}
          {canEdit && <Button className="h-11 gap-2" onClick={() => setForm({ id: null, values: blank })}><Plus className="size-4" /> Add contractor / office person</Button>}
        </>}
      />
      <div className="mb-4 grid gap-3 md:grid-cols-[1fr_200px_auto]">
        <SearchInput placeholder="Search name, phone, email…" value={q} onChange={(e) => setQ(e.target.value)} />
        <NativeSelect value={kind} onChange={(e) => setKind(e.target.value)}><option value="">Everyone</option>{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Show archived</label>
      </div>
      <TableCard>
        <table className="w-full min-w-[1000px]">
          <thead><tr><Th>Name</Th><Th>Kind</Th><Th>Contact</Th><Th>Pay</Th><Th>Start date</Th><Th>Sign-in</Th><Th>Status</Th><Th /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.kind}-${r.id}`} className={cn(!r.active && "opacity-50")}>
                <Td className="font-semibold">{r.name}{r.extra && <p className="text-xs font-normal text-slate-500">{r.extra}</p>}</Td>
                <Td>{KIND[r.kind]}</Td>
                <Td className="text-sm">{r.contact || "—"}</Td>
                <Td className="text-sm">{r.pay}</Td>
                <Td className="font-mono text-sm">{fmtDay(r.start)}</Td>
                <Td className="text-sm">{r.login ? `${ROLE_LABEL[r.login.role]}${r.login.active ? "" : " (off)"}` : <span className="text-slate-400">No access</span>}</Td>
                <Td className="text-sm">{r.status === "ACTIVE" ? (r.active ? "Active" : "Archived") : r.status === "TERMINATED" ? "Terminated" : "Resigned"}</Td>
                <Td className="text-right">{"team" in r && r.team ? (canEdit && <button className="rounded p-1.5 text-slate-400 hover:bg-slate-100" onClick={() => setForm({ id: r.id, values: toForm(r.team!) })} aria-label="Edit"><Pencil className="size-4" /></button>) : <Link href={r.href} className="text-xs font-semibold text-slate-700 hover:underline">Open →</Link>}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>
      {form && <TeamForm id={form.id} initial={form.values} onClose={() => setForm(null)} />}
    </>
  );
}

function TeamForm({ id, initial, onClose }: { id: string | null; initial: TeamInput; onClose: () => void }) {
  const { values: v, bind, set, errors, pending, submit } = useForm(initial);
  const payTypes = useOptions("PAY_TYPE", initial.payType);
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={id ? `Team member — ${initial.name}` : "Add team member"} size="xl"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={pending} onClick={() => submit((x) => saveTeamMember(id, x), onClose)}>{pending && <Loader2 className="animate-spin" />} Save</Button></>}>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Name" error={errors.name}><TextInput {...bind("name")} /></Field>
        <Field label="Kind"><NativeSelect {...bind("kind")}><option value="CONTRACTOR">Monthly contractor</option><option value="OFFICE">Office</option><option value="OWNER">Owner</option><option value="OTHER">Other</option></NativeSelect></Field>
        <Field label="Worker type"><NativeSelect {...bind("workerType")}><option value="1099">1099 contractor</option></NativeSelect></Field>
        <Field label="Phone" error={errors.phone}><TextInput {...bind("phone")} /></Field>
        <Field label="Email" error={errors.email}><TextInput {...bind("email")} /></Field>
        <Field label="Address"><TextInput {...bind("address")} /></Field>
        <Field label="Emergency contact"><TextInput {...bind("emergencyName")} /></Field>
        <Field label="Emergency phone"><TextInput {...bind("emergencyPhone")} /></Field>
        <Field label="Start date"><TextInput type="date" {...bind("startDate")} /></Field>
        <Field label="Pay type" error={errors.payType}><NativeSelect {...bind("payType")}>{payTypes.map((p) => <option key={p.code} value={p.code}>{p.label}</option>)}</NativeSelect></Field>
        <Field label={v.payType === "HOURLY" ? "Hourly rate ($)" : v.payType === "WEEKLY" ? "Weekly amount ($)" : "Monthly amount ($)"} error={errors.payAmount}><TextInput inputMode="decimal" className="font-mono" {...bind("payAmount")} /></Field>
        <Field label="How they are paid"><TextInput {...bind("paymentMethod")} placeholder="Direct deposit, Zelle, check" /></Field>
        <Field label="Tax ID from W-9"><TextInput className="font-mono" {...bind("taxId")} /></Field>
        <Field label="With the company"><NativeSelect {...bind("employmentStatus")}><option value="ACTIVE">Active</option><option value="TERMINATED">Terminated</option><option value="RESIGNED">Resigned</option></NativeSelect></Field>
        {v.employmentStatus !== "ACTIVE" && <Field label="Date they left" error={errors.endDate}><TextInput type="date" {...bind("endDate")} /></Field>}
        <label className="mt-7 flex items-center gap-2 text-sm"><input type="checkbox" className="size-4" checked={!!v.active} onChange={(e) => set("active", e.target.checked)} /> Active (not archived)</label>
        <Field label="Notes" className="sm:col-span-3"><TextArea {...bind("notes")} /></Field>
      </div>
      {id && <div className="mt-5"><PapersPanel entityType="TeamMember" entityId={id} title="Papers (W-9, contract, letters…)" suggest={["W-9"]} /></div>}
    </Modal>
  );
}
