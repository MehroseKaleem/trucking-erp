"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useSearchParams } from "next/navigation";
import { Ban, Loader2, Plus, Printer } from "lucide-react";
import { toast } from "sonner";
import type { Advance } from "@prisma/client";
import { PageHeader, StatCard, TableCard, Td, Th } from "@/components/common/page-header";
import { Field, FilterSelect, NativeSelect, SearchInput, TextInput } from "@/components/common/form";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import { useForm } from "@/components/common/use-form";
import { saveAdvance, voidAdvance, type AdvanceInput } from "@/app/actions/advances";
import { ADVANCE_METHODS } from "@/lib/catalog";
import { fmtDay, todayInCompanyTz } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

type Row = Advance & { personName: string; personId: string; enteredBy: string | null; repaidCents: number; balanceCents: number; history: { id: string; amountCents: number; statement: string; status: string; payDate: Date | null }[] };
type People = { drivers: { id: string; name: string }[]; dispatchers: { id: string; name: string }[]; team: { id: string; name: string }[] };

export function AdvancesView({ rows, people, canEdit }: { rows: Row[]; people: People; canEdit: boolean }) {
  const [q, setQ] = useState("");
  const [show, setShow] = useState<"open" | "all">("open");
  const [form, setForm] = useState<AdvanceInput | null>(null);
  const [pending, start] = useTransition();
  const sp = useSearchParams();
  useEffect(() => { const id = sp.get("open"); const r = id ? rows.find((x) => x.id === id) : null; if (r) { setShow("all"); setQ(r.personName); } }, [sp, rows]);
  const list = useMemo(() => rows.filter((r) => (show === "all" || (!r.voided && (r.kind === "ADVANCE" ? r.balanceCents > 0 : r.history.length === 0))) && (!q || r.personName.toLowerCase().includes(q.toLowerCase()))), [rows, show, q]);
  const owed = rows.filter((r) => r.kind === "ADVANCE" && !r.voided).reduce((s, r) => s + r.balanceCents, 0);
  const toPay = rows.filter((r) => r.kind === "REIMBURSEMENT" && !r.voided && r.history.length === 0).reduce((s, r) => s + r.amountCents, 0);
  const blank = (kind: "ADVANCE" | "REIMBURSEMENT"): AdvanceInput => ({ kind, payeeType: "DRIVER", payeeId: people.drivers[0]?.id ?? "", date: todayInCompanyTz(), amount: "", method: "Comchek", reference: "", note: "", repayMode: "ALL", repayPer: "" });

  return (
    <>
      <PageHeader
        title="Advances & Reimbursements"
        meta={["Cash advances are taken back on settlements", "Reimbursements are added to the next settlement at 100%"]}
        actions={canEdit && (
          <>
            <Button variant="outline" className="h-11 gap-2" onClick={() => setForm(blank("REIMBURSEMENT"))}><Plus className="size-4" /> Reimbursement</Button>
            <Button className="h-11 gap-2" onClick={() => setForm(blank("ADVANCE"))}><Plus className="size-4" /> Cash advance</Button>
          </>
        )}
      />
      <div className="mb-6 grid gap-5 sm:grid-cols-3">
        <StatCard label="Cash advances still owed" value={formatMoney(owed)} />
        <StatCard label="Reimbursements to pay" value={formatMoney(toPay)} />
        <StatCard label="People with a balance" value={new Set(rows.filter((r) => r.kind === "ADVANCE" && r.balanceCents > 0).map((r) => r.personId)).size} />
      </div>
      <div className="mb-4 grid gap-3 md:grid-cols-[1fr_200px]">
        <SearchInput placeholder="Search person…" value={q} onChange={(e) => setQ(e.target.value)} />
        <FilterSelect value={show} onChange={(e) => setShow(e.target.value as "open")}><option value="open">Still open</option><option value="all">All (incl. paid back & voided)</option></FilterSelect>
      </div>
      <TableCard>
        <table className="w-full min-w-[1050px]">
          <thead><tr><Th>Date</Th><Th>Person</Th><Th>Type</Th><Th>How paid</Th><Th>Paid back</Th><Th className="text-right">Amount</Th><Th className="text-right">Balance left</Th><Th>On statements</Th><Th className="text-right">Actions</Th></tr></thead>
          <tbody>
            {list.length === 0 && <tr><td colSpan={9} className="py-12 text-center text-sm text-slate-400">Nothing open.</td></tr>}
            {list.map((r) => (
              <tr key={r.id} className={cn(r.voided && "opacity-50")}>
                <Td className="font-mono">{fmtDay(r.date)}</Td>
                <Td><p className="font-semibold">{r.personName}</p>{r.enteredBy && <p className="text-xs text-slate-500">by {r.enteredBy}</p>}</Td>
                <Td>{r.kind === "ADVANCE" ? "Cash advance" : "Reimbursement"}{r.voided && <span className="ml-1 text-xs text-red-600">(voided)</span>}</Td>
                <Td className="text-sm">{r.method}{r.reference ? ` #${r.reference}` : ""}{r.note ? <p className="text-xs text-slate-500">{r.note}</p> : null}</Td>
                <Td className="text-sm">{r.kind === "ADVANCE" ? (r.repayMode === "FIXED" ? `${formatMoney(r.repayPerCents ?? 0)} each settlement` : "All on the next settlement") : "Added to next settlement"}</Td>
                <Td className="text-right font-mono">{formatMoney(r.amountCents)}</Td>
                <Td className="text-right font-mono font-bold">{r.kind === "ADVANCE" ? formatMoney(r.balanceCents) : r.history.length ? "Paid" : "Due"}</Td>
                <Td className="text-xs">{r.history.map((h) => <p key={h.id}>{h.statement} {formatMoney(h.amountCents)} {h.status === "PAID" ? "" : "(pending)"}</p>)}</Td>
                <Td className="text-right whitespace-nowrap">
                  <a href={`/print/advances/${r.payeeType}/${r.personId}`} target="_blank" rel="noreferrer" className="inline-flex rounded p-1.5 text-slate-400 hover:bg-slate-100" title="Advance statement"><Printer className="size-4" /></a>
                  {canEdit && !r.voided && r.history.length === 0 && <button disabled={pending} onClick={() => confirm("Void this entry? It stays on record but no longer counts.") && start(async () => { const x = await voidAdvance(r.id); if (x.ok) toast.success(x.message); else toast.error(x.error); })} className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" title="Void"><Ban className="size-4" /></button>}
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>
      {form && <AdvanceForm initial={form} people={people} onClose={() => setForm(null)} />}
    </>
  );
}

function AdvanceForm({ initial, people, onClose }: { initial: AdvanceInput; people: People; onClose: () => void }) {
  const { values: v, bind, set, errors, pending, submit } = useForm<AdvanceInput>(initial);
  const list = v.payeeType === "DRIVER" ? people.drivers : v.payeeType === "DISPATCHER" ? people.dispatchers : people.team;
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={v.kind === "ADVANCE" ? "Record a cash advance" : "Record a reimbursement"} size="md"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={pending} onClick={() => submit((x) => saveAdvance(null, x), onClose)}>{pending && <Loader2 className="animate-spin" />} Save</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Person type">
          <NativeSelect value={v.payeeType} onChange={(e) => { const t = e.target.value as AdvanceInput["payeeType"]; set("payeeType", t); set("payeeId", (t === "DRIVER" ? people.drivers : t === "DISPATCHER" ? people.dispatchers : people.team)[0]?.id ?? ""); }}>
            <option value="DRIVER">Driver</option><option value="DISPATCHER">Dispatcher</option><option value="CONTRACTOR">Contractor / office</option>
          </NativeSelect>
        </Field>
        <Field label="Person" error={errors.payeeId}><NativeSelect {...bind("payeeId")}>{list.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</NativeSelect></Field>
        <Field label="Date" error={errors.date}><TextInput type="date" {...bind("date")} /></Field>
        <Field label="Amount ($)" error={errors.amount}><TextInput inputMode="decimal" className="font-mono" {...bind("amount")} /></Field>
        <Field label="How it was paid"><NativeSelect {...bind("method")}>{ADVANCE_METHODS.map((m) => <option key={m}>{m}</option>)}</NativeSelect></Field>
        <Field label="Reference number"><TextInput className="font-mono" {...bind("reference")} placeholder="Comchek / Zelle #" /></Field>
        <Field label="Note" className="sm:col-span-2"><TextInput {...bind("note")} placeholder={v.kind === "REIMBURSEMENT" ? "Lumper paid by driver at Memphis DC" : ""} /></Field>
        {v.kind === "ADVANCE" && (
          <>
            <Field label="How it is paid back"><NativeSelect {...bind("repayMode")}><option value="ALL">All on the next settlement</option><option value="FIXED">A set amount each settlement</option></NativeSelect></Field>
            {v.repayMode === "FIXED" && <Field label="Amount each settlement ($)" error={errors.repayPer}><TextInput inputMode="decimal" className="font-mono" {...bind("repayPer")} placeholder="100.00" /></Field>}
          </>
        )}
      </div>
    </Modal>
  );
}
