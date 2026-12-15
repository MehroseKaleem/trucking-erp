"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useSearchParams } from "next/navigation";
import { CirclePlus, Download, FileDown, Loader2, Paperclip, Plus, Printer, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import type { PayLine, PayStatement, Settlement, StatementStatus } from "@prisma/client";
import { PageHeader, StatCard, TableCard, Td, Th } from "@/components/common/page-header";
import { Field, FilterSelect, NativeSelect, SearchInput, TextArea, TextInput } from "@/components/common/form";
import { Modal } from "@/components/common/modal";
import { PayDialog } from "@/components/common/pay-dialog";
import { PapersPanel } from "@/components/common/papers-panel";
import { Button } from "@/components/ui/button";
import { useForm } from "@/components/common/use-form";
import { askDuplicate } from "@/components/common/duplicate-host";
import { moveLoadToDriver } from "@/app/actions/loads";
import { downloadCsv } from "@/components/loads/load-utils";
import {
  approveStatement, cancelStatement, createAdjustment, createStatement, draftStatement, payStatement, quickAddLoad, statementForPaidLoads,
  type AdjustmentInput, type StatementLineInput,
} from "@/app/actions/payroll";
import { fmtDate, fmtDay, todayInCompanyTz } from "@/lib/dates";
import { centsToDollarsInput, dollarsToCents, formatMoney } from "@/lib/money";
import { addDaysStr, dispatcherPayDate, driverPayDate, LINE_KIND_LABEL, monthlyPayDate, weekStartOf } from "@/lib/pay-schedule";
import { cn } from "@/lib/utils";

type SRow = Settlement & {
  lane: string | null;
  load: { loadNumber: string; deliveredAt: Date | null; pickupDate: Date; rateCents: number; extrasCents: number } | null;
  driver: { id: string; name: string };
  statement: { number: string; status: StatementStatus } | null;
};
type Line = Omit<PayLine, "quantity"> & { quantity: number | null };
type StRow = Omit<PayStatement, never> & { payeeName: string; taxId: string | null; lines: Line[] };
type Person = { id: string; name: string; employmentStatus?: string };
type People = { drivers: Person[]; dispatchers: Person[]; team: (Person & { payType: string; payAmountCents: number })[] };
type Period = { weekStart: string; payDate: string; dispatcherPayDate: string };

const ST_LABEL: Record<StatementStatus, string> = { PENDING_APPROVAL: "Waiting for approval", APPROVED: "Approved — waiting to be paid", PAID: "Paid" };
const ST_TEXT: Record<StatementStatus, string> = { PENDING_APPROVAL: "text-orange-600", APPROVED: "text-blue-600", PAID: "text-emerald-600" };
const PAYEE = { DRIVER: "Driver", DISPATCHER: "Dispatcher", CONTRACTOR: "Contractor" } as const;

export function SettlementsView({
  settlements, statements, people, customers, periods, schedule, perms,
}: {
  settlements: SRow[]; statements: StRow[]; people: People; customers: { id: string; name: string }[]; periods: Period[];
  schedule: { driverLag: number; dispatcherLag: number };
  perms: { pay: boolean; create: boolean; ownDispatcherId: string | null };
}) {
  const sp = useSearchParams();
  const due = settlements.filter((s) => s.status === "DUE" && !s.statementId);
  const paidLoose = settlements.filter((s) => s.status === "PAID" && !s.statementId);
  const [tab, setTab] = useState<"waiting" | "paid" | "loads" | "1099">((sp.get("tab") as "loads") ?? "waiting");
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [who, setWho] = useState("");
  const [creating, setCreating] = useState<{ payeeType: keyof typeof PAYEE; payeeId: string } | null>(null);
  const [viewing, setViewing] = useState<StRow | null>(null);
  const [payingSt, setPayingSt] = useState<StRow | null>(null);
  const [adjusting, setAdjusting] = useState<SRow | null>(null);
  const [moving, setMoving] = useState<SRow | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [year, setYear] = useState(todayInCompanyTz().slice(0, 4));
  const [pending, start] = useTransition();

  useEffect(() => {
    const id = sp.get("open");
    const st = id ? statements.find((s) => s.id === id) : null;
    if (st) setViewing(st);
  }, [sp, statements]);

  const waiting = statements.filter((s) => s.status !== "PAID");
  const paid = statements.filter((s) => s.status === "PAID");
  const filterSt = (list: StRow[]) => {
    const n = q.trim().toLowerCase();
    return list.filter((s) => (!who || s.payeeName === who) && (!n || [s.number, s.payeeName, s.paymentRef, ...s.lines.map((l) => l.description)].filter(Boolean).join(" ").toLowerCase().includes(n)));
  };

  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>) =>
    start(async () => {
      const r = await fn();
      if (r.ok) toast.success(r.message);
      else toast.error(r.error);
    });

  // Year-end 1099: total paid to each contractor in the year (by pay date), with their W-9 tax ID.
  const ten99 = useMemo(() => {
    const m = new Map<string, { name: string; type: string; taxId: string | null; cents: number; count: number }>();
    for (const s of paid) {
      const y = (s.payDate ?? s.paidAt)?.toISOString().slice(0, 4);
      if (y !== year) continue;
      const k = `${s.payeeType}-${s.payeeName}`;
      const cur = m.get(k) ?? { name: s.payeeName, type: PAYEE[s.payeeType as keyof typeof PAYEE], taxId: s.taxId, cents: 0, count: 0 };
      cur.cents += s.netCents - s.reimbursementCents; // reimbursements are not income
      cur.count++;
      m.set(k, cur);
    }
    return [...m.values()].sort((a, b) => b.cents - a.cents);
  }, [paid, year]);

  const allNames = [...new Set(statements.map((s) => s.payeeName))].sort();

  return (
    <>
      <PageHeader
        title="Pay Statements"
        meta={["Drivers, dispatchers & monthly contractors", "Everyone is a 1099 contractor — no tax is taken out", "Driver pay = load × % + extras + reimbursements − cash advance repayments"]}
        actions={
          <>
            {picked.size > 0 && (
              <Button variant="outline" className="h-11 gap-2 px-4" onClick={() => [...picked].forEach((id, i) => setTimeout(() => window.open(`/api/statements/${id}/pdf?download=1`, "_blank"), i * 400))}>
                <FileDown className="size-4" /> Save {picked.size} as PDFs
              </Button>
            )}
            {(perms.create || perms.ownDispatcherId) && (
              <Button className="h-11 gap-2 px-5 text-[15px]" onClick={() => setCreating(perms.ownDispatcherId ? { payeeType: "DISPATCHER", payeeId: perms.ownDispatcherId } : { payeeType: "DRIVER", payeeId: people.drivers[0]?.id ?? "" })}>
                <Plus className="size-4" /> New pay statement
              </Button>
            )}
          </>
        }
      />

      <div className="mb-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Waiting to be paid" value={formatMoney(waiting.reduce((a, s) => a + s.netCents, 0))} sub={`${waiting.length} statement${waiting.length === 1 ? "" : "s"}`} />
        <StatCard label="Loads not on a statement yet" value={formatMoney(due.reduce((a, s) => a + s.netCents, 0))} sub={`${due.length} load / adjustment line${due.length === 1 ? "" : "s"}`} />
        <StatCard label="Paid this year" value={formatMoney(paid.filter((s) => (s.payDate ?? s.paidAt)?.toISOString().slice(0, 4) === todayInCompanyTz().slice(0, 4)).reduce((a, s) => a + s.netCents, 0))} sub="All lines on paid statements" />
        <StatCard label="Paid loads with no statement" value={paidLoose.length} valueClass={paidLoose.length ? "text-orange-600" : ""} sub={paidLoose.length ? "Put them on a statement (Loads due tab)" : "Every paid load is on a statement"} />
      </div>

      <div className="mb-4 flex h-11 w-fit max-w-full items-center overflow-x-auto rounded-lg border border-slate-200 bg-slate-100 p-1">
        {([["waiting", `Waiting to be paid (${waiting.length})`], ["paid", `Paid (${paid.length})`], ...(perms.create ? [["loads", `Loads due (${due.length + paidLoose.length})`], ["1099", "Year-end 1099"]] : [])] as [typeof tab, string][]).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={cn("h-full shrink-0 rounded-md px-4 text-sm whitespace-nowrap", tab === k ? "bg-white font-medium text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900")}>{l}</button>
        ))}
      </div>

      {(tab === "waiting" || tab === "paid") && (
        <>
          <div className="mb-4 grid gap-3 md:grid-cols-[1fr_240px]">
            <SearchInput placeholder="Search statement #, person, load #…" value={q} onChange={(e) => setQ(e.target.value)} />
            <FilterSelect value={who} onChange={(e) => setWho(e.target.value)}>
              <option value="">Everyone</option>
              {allNames.map((n) => <option key={n}>{n}</option>)}
            </FilterSelect>
          </div>
          <TableCard>
            <table className="w-full min-w-[1050px]">
              <thead>
                <tr>
                  <Th className="w-8" /><Th>Statement #</Th><Th>Paid to</Th><Th>Pay week / period</Th><Th>Pay date</Th><Th className="text-right">Lines</Th><Th className="text-right">Net pay</Th><Th>Status</Th><Th className="text-right">Actions</Th>
                </tr>
              </thead>
              <tbody>
                {filterSt(tab === "waiting" ? waiting : paid).length === 0 && <tr><td colSpan={9} className="py-12 text-center text-sm text-slate-400">No statements.</td></tr>}
                {filterSt(tab === "waiting" ? waiting : paid).map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/60">
                    <Td><input type="checkbox" className="size-4" checked={picked.has(s.id)} onChange={(e) => setPicked((p) => { const n = new Set(p); if (e.target.checked) n.add(s.id); else n.delete(s.id); return n; })} aria-label={`Select ${s.number}`} /></Td>
                    <Td><button className="font-mono font-bold text-slate-900 hover:underline" onClick={() => setViewing(s)}>{s.number}</button>{s.finalPayment && <p className="text-xs font-semibold text-red-600">Final payment</p>}</Td>
                    <Td><p className="font-semibold text-slate-900">{s.payeeName}</p><p className="text-xs text-slate-500">{PAYEE[s.payeeType as keyof typeof PAYEE]}</p></Td>
                    <Td className="font-mono text-sm">{fmtDay(s.periodStart)} – {fmtDay(s.periodEnd)}</Td>
                    <Td className="font-mono text-sm">{fmtDay(s.payDate)}</Td>
                    <Td className="text-right font-mono">{s.lines.length}</Td>
                    <Td className="text-right font-mono font-bold">{formatMoney(s.netCents)}</Td>
                    <Td><span className={cn("text-sm font-semibold", ST_TEXT[s.status])}>{ST_LABEL[s.status]}</span>{s.paidAt && <p className="text-xs text-slate-500">{fmtDate(s.paidAt)} · {s.paymentRef}</p>}</Td>
                    <Td className="text-right whitespace-nowrap">
                      <a href={`/print/statement/${s.id}`} target="_blank" rel="noreferrer" className="inline-flex rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" title="Print"><Printer className="size-4" /></a>
                      <a href={`/api/statements/${s.id}/pdf`} target="_blank" rel="noreferrer" className="inline-flex rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" title="PDF with attached papers"><FileDown className="size-4" /></a>
                      {perms.pay && s.status === "PENDING_APPROVAL" && <button disabled={pending} onClick={() => run(() => approveStatement(s.id))} className="ml-1 rounded-md bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100">Approve</button>}
                      {perms.pay && s.status === "APPROVED" && <button disabled={pending} onClick={() => setPayingSt(s)} className="ml-1 rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100">Pay</button>}
                      {perms.create && s.status !== "PAID" && <button disabled={pending} onClick={() => confirm(`Cancel ${s.number}? Its loads become due again.`) && run(() => cancelStatement(s.id))} className="ml-1 rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" title="Cancel statement"><X className="size-4" /></button>}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableCard>
        </>
      )}

      {tab === "loads" && (
        <>
          {paidLoose.length > 0 && (
            <section className="mb-5 rounded-xl border border-orange-200 bg-orange-50 p-4 text-sm text-orange-900">
              <p className="font-semibold">Paid loads that are on no statement</p>
              <p className="mb-2">Every paid load must be on a statement. Put them on one so earnings, “Paid”, Reports and the owner P&amp;L show them.</p>
              {[...new Set(paidLoose.map((s) => s.driverId))].map((d) => {
                const mine = paidLoose.filter((s) => s.driverId === d);
                return (
                  <div key={d} className="flex flex-wrap items-center gap-3 py-1">
                    <span><b>{mine[0].driver.name}</b>: {mine.map((s) => s.load?.loadNumber ?? "adjustment").join(", ")} ({formatMoney(mine.reduce((a, s) => a + s.netCents, 0))})</span>
                    <Button size="sm" disabled={pending} onClick={() => run(() => statementForPaidLoads(d))}>Put on a statement</Button>
                  </div>
                );
              })}
            </section>
          )}
          <TableCard>
            <table className="w-full min-w-[950px]">
              <thead><tr><Th>Load</Th><Th>Driver</Th><Th>Pickup (pay week)</Th><Th>Lane</Th><Th className="text-right">Load total</Th><Th className="text-right">Driver pay</Th><Th className="text-right">Actions</Th></tr></thead>
              <tbody>
                {due.length === 0 && <tr><td colSpan={7} className="py-12 text-center text-sm text-slate-400">Every delivered load is on a pay statement.</td></tr>}
                {due.map((s) => (
                  <tr key={s.id}>
                    <Td className="font-mono font-bold">{s.load?.loadNumber ?? "Adjustment"}</Td>
                    <Td>{s.driver.name}</Td>
                    <Td className="font-mono text-sm">{s.load ? `${fmtDate(s.load.pickupDate)} (week of ${fmtDay(new Date(`${weekStartOf(s.load.pickupDate.toISOString().slice(0, 10))}T00:00:00Z`))})` : fmtDate(s.createdAt)}</Td>
                    <Td className="text-slate-600">{s.lane ?? s.memo}</Td>
                    <Td className="text-right font-mono">{s.load ? formatMoney(s.load.rateCents + s.load.extrasCents) : "—"}</Td>
                    <Td className="text-right font-mono font-bold">{formatMoney(s.netCents)}</Td>
                    <Td className="text-right whitespace-nowrap">
                      {s.load && <button onClick={() => setAdjusting(s)} className="rounded-md px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100">Adjust</button>}
                      {s.load && <button onClick={() => setMoving(s)} className="rounded-md px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100">Move to another driver</button>}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableCard>
        </>
      )}

      {tab === "1099" && (
        <>
          <div className="mb-4 flex items-center gap-3">
            <Field label="Tax year" className="w-32"><NativeSelect value={year} onChange={(e) => setYear(e.target.value)}>{[0, 1, 2].map((i) => String(Number(todayInCompanyTz().slice(0, 4)) - i)).map((y) => <option key={y}>{y}</option>)}</NativeSelect></Field>
            <Button variant="outline" className="mt-6 gap-2" onClick={() => downloadCsv(`1099-${year}.csv`, ["Name", "Type", "Tax ID (W-9)", "Statements", "Total paid"], ten99.map((r) => [r.name, r.type, r.taxId ?? "MISSING", r.count, (r.cents / 100).toFixed(2)]))}><Download className="size-4" /> CSV</Button>
            <a href={`/print/1099/${year}`} target="_blank" rel="noreferrer" className="mt-6"><Button variant="outline" className="gap-2"><Printer className="size-4" /> Print</Button></a>
          </div>
          <TableCard>
            <table className="w-full min-w-[700px]">
              <thead><tr><Th>Contractor</Th><Th>Type</Th><Th>Tax ID (from W-9)</Th><Th className="text-right">Statements</Th><Th className="text-right">Total paid {year}</Th></tr></thead>
              <tbody>
                {ten99.length === 0 && <tr><td colSpan={5} className="py-10 text-center text-sm text-slate-400">No paid statements in {year}.</td></tr>}
                {ten99.map((r) => (
                  <tr key={`${r.type}-${r.name}`}>
                    <Td className="font-semibold">{r.name}</Td><Td>{r.type}</Td>
                    <Td className="font-mono">{r.taxId ?? <span className="text-orange-600">Missing — add it on their record</span>}</Td>
                    <Td className="text-right font-mono">{r.count}</Td>
                    <Td className="text-right font-mono font-bold">{formatMoney(r.cents)}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableCard>
          <p className="mt-2 text-xs text-slate-500">Totals are net pay on paid statements, less reimbursements (reimbursements are not income).</p>
        </>
      )}

      {creating && (
        <StatementEditor
          initial={creating}
          people={people}
          customers={customers}
          periods={periods}
          schedule={schedule}
          lockPayee={!!perms.ownDispatcherId}
          onClose={() => setCreating(null)}
        />
      )}
      {viewing && <StatementDetails st={viewing} onClose={() => setViewing(null)} canAttach={perms.create} />}
      {payingSt && (
        <PayDialog
          onClose={() => setPayingSt(null)}
          title={`Pay ${payingSt.number}`}
          summary={<>Pay <b>{payingSt.payeeName}</b> <b className="font-mono">{formatMoney(payingSt.netCents)}</b>.</>}
          amountLabel={formatMoney(payingSt.netCents)}
          onPay={(p) => payStatement(payingSt.id, p)}
        />
      )}
      {adjusting && <AdjustDialog s={adjusting} onClose={() => setAdjusting(null)} />}
      {moving && <MoveDialog s={moving} drivers={people.drivers} onClose={() => setMoving(null)} />}
    </>
  );
}

function StatementDetails({ st, onClose, canAttach }: { st: StRow; onClose: () => void; canAttach: boolean }) {
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={`${st.number} · ${st.payeeName}`} description={`${fmtDay(st.periodStart)} – ${fmtDay(st.periodEnd)} · pay date ${fmtDay(st.payDate)} · ${ST_LABEL[st.status]}`} size="lg">
      <table className="w-full text-sm">
        <thead><tr className="text-left text-xs font-bold text-slate-500 uppercase"><th className="py-2">Line</th><th className="py-2">Description</th><th className="py-2 text-right">Amount</th></tr></thead>
        <tbody>
          {st.lines.map((l) => (
            <tr key={l.id} className="border-t border-slate-100">
              <td className="py-2 text-slate-500">{LINE_KIND_LABEL[l.kind] ?? l.kind}</td>
              <td className="py-2">{l.description}{l.quantity != null ? ` · ${l.quantity} h` : ""}</td>
              <td className={cn("py-2 text-right font-mono", l.amountCents < 0 && "text-red-600")}>{formatMoney(l.amountCents)}</td>
            </tr>
          ))}
          <tr className="border-t-2 border-slate-300 font-bold"><td className="py-2" colSpan={2}>Net pay</td><td className="py-2 text-right font-mono">{formatMoney(st.netCents)}</td></tr>
        </tbody>
      </table>
      {st.notes && <p className="mt-3 text-sm text-slate-600">{st.notes}</p>}
      <div className="mt-5">
        <PapersPanel entityType="PayStatement" entityId={st.id} title="Attached papers (print right after the statement)" defaultCategory="Settlement Attachment" />
        {!canAttach && null}
      </div>
    </Modal>
  );
}

type EditLine = StatementLineInput & { include: boolean; key: string };

function StatementEditor({
  initial, people, customers, periods, schedule, lockPayee, onClose,
}: {
  initial: { payeeType: keyof typeof PAYEE; payeeId: string }; people: People; customers: { id: string; name: string }[]; periods: Period[];
  schedule: { driverLag: number; dispatcherLag: number }; lockPayee: boolean; onClose: () => void;
}) {
  const today = todayInCompanyTz();
  const [payeeType, setPayeeType] = useState(initial.payeeType);
  const [payeeId, setPayeeId] = useState(initial.payeeId);
  const member = people.team.find((t) => t.id === payeeId);
  const monthly = payeeType === "CONTRACTOR" && member?.payType === "MONTHLY";
  // Drivers are paid one week behind; dispatchers for the week just worked.
  const defaultWeek = addDaysStr(weekStartOf(today), payeeType === "DRIVER" ? -14 : -7);
  const [week, setWeek] = useState(defaultWeek);
  const [month, setMonth] = useState(() => { const d = new Date(`${today.slice(0, 7)}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); });
  const period = monthly
    ? { start: `${month}-01`, end: new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10) }
    : { start: weekStartOf(week), end: addDaysStr(weekStartOf(week), 6) };
  const pp = periods.find((p) => p.weekStart === period.start);
  const suggestedPayDate = monthly ? monthlyPayDate(month) : payeeType === "DISPATCHER" ? pp?.dispatcherPayDate ?? dispatcherPayDate(period.start, schedule.dispatcherLag) : pp?.payDate ?? driverPayDate(period.start, schedule.driverLag);
  const [payDate, setPayDate] = useState(suggestedPayDate);
  useEffect(() => setPayDate(suggestedPayDate), [suggestedPayDate]);
  const [lines, setLines] = useState<EditLine[] | null>(null);
  const [finalPayment, setFinal] = useState(false);
  // Leaving the company: the last settlement turns on "final payment" (prints a Notice of final payment).
  const leaving = [...people.drivers, ...people.dispatchers, ...people.team].find((p) => p.id === payeeId)?.employmentStatus;
  useEffect(() => setFinal(!!leaving && leaving !== "ACTIVE"), [leaving]);
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState(false);
  const [pending, start] = useTransition();

  const load = async () => {
    if (!payeeId) return;
    setLoading(true);
    const r = await draftStatement({ payeeType, payeeId, periodStart: period.start, periodEnd: period.end });
    setLoading(false);
    if (!r.ok || !r.data) return toast.error(r.ok ? "Nothing found." : r.error);
    setLines(r.data.lines.map((l, i) => ({
      kind: l.kind as EditLine["kind"], description: l.description, amount: centsToDollarsInput(l.amountCents), loadId: l.loadId, settlementId: l.settlementId, advanceId: l.advanceId,
      quantity: l.quantity != null ? String(l.quantity) : null, rateText: l.rateText, baseCents: l.baseCents, include: !l.optional, key: `${i}-${Date.now()}`,
    })));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [payeeType, payeeId, period.start, period.end]);

  const set = (key: string, patch: Partial<EditLine>) => setLines((ls) => ls?.map((l) => (l.key === key ? { ...l, ...patch } : l)) ?? null);
  const signed = (l: EditLine) => { const c = dollarsToCents(String(l.amount)) || 0; return l.kind === "ADVANCE_REPAYMENT" || l.kind === "DEDUCTION" ? -Math.abs(c) : l.kind === "EXTRA" ? c : Math.abs(c); };
  const chosen = (lines ?? []).filter((l) => l.include);
  const net = chosen.reduce((s, l) => s + signed(l), 0);
  const hourly = (l: EditLine) => l.kind === "HOURS" && member ? (Number(l.quantity) || 0) * member.payAmountCents : null;

  const save = () =>
    start(async () => {
      const send = (reason?: string) => createStatement({
        payeeType, payeeId, periodStart: period.start, periodEnd: period.end, payDate, finalPayment, notes, duplicateReason: reason,
        lines: chosen.map(({ include: _i, key: _k, ...l }) => ({ ...l, amount: l.kind === "HOURS" && member ? centsToDollarsInput(hourly({ ...l, include: true, key: "" }) ?? 0) : String(l.amount) })),
      });
      let r = await send();
      if (!r.ok && r.duplicate) {
        const reason = await askDuplicate(r.duplicate);
        if (!reason) return;
        r = await send(reason);
      }
      if (r.ok) { toast.success(r.message); onClose(); } else toast.error(r.error);
    });

  const list = payeeType === "DRIVER" ? people.drivers : payeeType === "DISPATCHER" ? people.dispatchers : people.team;

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="New pay statement" description="Lines are suggested from loads, advances and reimbursements. Untick or change anything before saving." size="xl"
      footer={<><Button variant="outline" className="h-10 px-5" onClick={onClose}>Cancel</Button><Button className="h-10 px-5" disabled={pending || !chosen.length} onClick={save}>{pending && <Loader2 className="animate-spin" />} Save statement ({formatMoney(net)})</Button></>}>
      <div className="grid gap-4 sm:grid-cols-4">
        <Field label="Who is paid">
          <NativeSelect value={payeeType} disabled={lockPayee} onChange={(e) => { const t = e.target.value as keyof typeof PAYEE; setPayeeType(t); setPayeeId((t === "DRIVER" ? people.drivers : t === "DISPATCHER" ? people.dispatchers : people.team)[0]?.id ?? ""); }}>
            {Object.entries(PAYEE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Person">
          <NativeSelect value={payeeId} disabled={lockPayee} onChange={(e) => setPayeeId(e.target.value)}>
            {list.map((p) => <option key={p.id} value={p.id}>{p.name}{p.employmentStatus && p.employmentStatus !== "ACTIVE" ? ` (${p.employmentStatus.toLowerCase()})` : ""}</option>)}
          </NativeSelect>
        </Field>
        {monthly ? (
          <Field label="Month"><TextInput type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></Field>
        ) : (
          <Field label="Pay week (Mon–Sun)" hint={`${fmtDay(new Date(`${period.start}T00:00:00Z`))} – ${fmtDay(new Date(`${period.end}T00:00:00Z`))}`}><TextInput type="date" value={week} onChange={(e) => e.target.value && setWeek(e.target.value)} /></Field>
        )}
        <Field label="Pay date" hint={payeeType === "DRIVER" ? "Wednesday 10 days after the week ends" : payeeType === "DISPATCHER" ? "Next Wednesday" : "Once a month"}><TextInput type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} /></Field>
      </div>

      <div className="mt-5 overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full min-w-[760px] text-sm">
          <thead><tr className="bg-slate-50 text-left text-xs font-bold text-slate-600 uppercase"><th className="w-8 p-2" /><th className="p-2">Line</th><th className="p-2">Description</th><th className="w-28 p-2">Hours</th><th className="w-36 p-2 text-right">Amount</th><th className="w-8 p-2" /></tr></thead>
          <tbody>
            {loading && <tr><td colSpan={6} className="p-6 text-center text-slate-500"><Loader2 className="mx-auto size-5 animate-spin" /></td></tr>}
            {!loading && lines?.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-slate-400">Nothing due for this person. Add a line below.</td></tr>}
            {!loading && lines?.map((l) => (
              <tr key={l.key} className={cn("border-t border-slate-100", !l.include && "text-slate-400")}>
                <td className="p-2"><input type="checkbox" className="size-4" checked={l.include} onChange={(e) => set(l.key, { include: e.target.checked })} /></td>
                <td className="p-2">
                  {l.loadId || l.settlementId || l.advanceId ? <span className="text-xs font-semibold">{LINE_KIND_LABEL[l.kind]}</span> : (
                    <select className="rounded border border-slate-200 px-1 py-1 text-xs" value={l.kind} onChange={(e) => set(l.key, { kind: e.target.value as EditLine["kind"] })}>
                      {["BONUS", "EXTRA", "REIMBURSEMENT", "HOURS", "FLAT", "DEDUCTION"].map((k) => <option key={k} value={k}>{LINE_KIND_LABEL[k]}</option>)}
                    </select>
                  )}
                </td>
                <td className="p-2"><input className="w-full rounded border border-slate-200 px-2 py-1" value={l.description} onChange={(e) => set(l.key, { description: e.target.value })} /></td>
                <td className="p-2">{l.kind === "HOURS" ? <input className="w-20 rounded border border-slate-200 px-2 py-1 font-mono" inputMode="decimal" value={l.quantity ?? ""} onChange={(e) => set(l.key, { quantity: e.target.value })} /> : ""}</td>
                <td className="p-2 text-right">
                  {l.kind === "HOURS" && member ? <span className="font-mono">{formatMoney(hourly(l) ?? 0)}</span> : (
                    <input className={cn("w-28 rounded border border-slate-200 px-2 py-1 text-right font-mono", (l.kind === "ADVANCE_REPAYMENT" || l.kind === "DEDUCTION") && "text-red-600")} inputMode="decimal" value={String(l.amount)} onChange={(e) => set(l.key, { amount: e.target.value })} />
                  )}
                </td>
                <td className="p-2">{!l.loadId && !l.settlementId && !l.advanceId && <button onClick={() => setLines((ls) => ls?.filter((x) => x.key !== l.key) ?? null)} className="text-slate-400 hover:text-red-600" aria-label="Remove line"><Trash2 className="size-4" /></button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        <button onClick={() => setLines((ls) => [...(ls ?? []), { kind: "BONUS", description: "Safety / on-time bonus", amount: "", include: true, key: `n${Date.now()}` }])} className="flex items-center gap-1.5 text-sm font-semibold text-slate-800"><CirclePlus className="size-4" /> Add a line</button>
        {payeeType === "DRIVER" && <button onClick={() => setAdding(true)} className="flex items-center gap-1.5 text-sm font-semibold text-slate-800"><CirclePlus className="size-4" /> Add a load</button>}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4" checked={finalPayment} onChange={(e) => setFinal(e.target.checked)} /> Final payment (prints a Notice of final payment)</label>
        <p className="ml-auto font-mono text-lg font-bold">Net {formatMoney(net)}</p>
      </div>
      <p className="mt-1 text-xs text-slate-500">Fuel, tolls, insurance and other costs are company costs — they are never taken out of a driver&apos;s pay. Only cash advance repayments are.</p>
      <Field label="Notes (optional)" className="mt-3"><TextArea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      {adding && <QuickLoad driverId={payeeId} customers={customers} defaultDate={period.start} onClose={(added) => { setAdding(false); if (added) load(); }} />}
    </Modal>
  );
}

function QuickLoad({ driverId, customers, defaultDate, onClose }: { driverId: string; customers: { id: string; name: string }[]; defaultDate: string; onClose: (added: boolean) => void }) {
  const { bind, errors, pending, submit } = useForm({ driverId, customerId: customers[0]?.id ?? "", tripNumber: "", pickupDate: defaultDate, fromCity: "", fromState: "TX", toCity: "", toState: "", rate: "", miles: "" });
  return (
    <Modal open onOpenChange={(o) => !o && onClose(false)} title="Add a load to this statement" description="It is also saved to the loads list." size="md"
      footer={<><Button variant="outline" onClick={() => onClose(false)}>Cancel</Button><Button disabled={pending} onClick={() => submit(quickAddLoad, () => onClose(true))}>{pending && <Loader2 className="animate-spin" />} Add load</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Broker" error={errors.customerId}><NativeSelect {...bind("customerId")}>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</NativeSelect></Field>
        <Field label="Trip / load #" error={errors.tripNumber}><TextInput {...bind("tripNumber")} /></Field>
        <Field label="Pickup date" error={errors.pickupDate}><TextInput type="date" {...bind("pickupDate")} /></Field>
        <Field label="Load amount ($)" error={errors.rate}><TextInput inputMode="decimal" className="font-mono" {...bind("rate")} /></Field>
        <Field label="From city" error={errors.fromCity}><TextInput {...bind("fromCity")} /></Field>
        <Field label="State" error={errors.fromState}><TextInput maxLength={2} className="uppercase" {...bind("fromState")} /></Field>
        <Field label="To city" error={errors.toCity}><TextInput {...bind("toCity")} /></Field>
        <Field label="State" error={errors.toState}><TextInput maxLength={2} className="uppercase" {...bind("toState")} /></Field>
        <Field label="Miles" error={errors.miles}><TextInput inputMode="numeric" {...bind("miles")} /></Field>
      </div>
    </Modal>
  );
}

function AdjustDialog({ s, onClose }: { s: SRow; onClose: () => void }) {
  const { bind, errors, pending, submit } = useForm<AdjustmentInput>({ settlementId: s.id, amount: "", memo: "" });
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={`Adjust ${s.load?.loadNumber}`} description={`${s.driver.name} · goes on the next pay statement`} size="md"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={pending} onClick={() => submit(createAdjustment, onClose)}>{pending && <Loader2 className="animate-spin" />} Save adjustment</Button></>}>
      <div className="grid gap-4">
        <Field label="Amount ($, negative to take back)" error={errors.amount}><TextInput inputMode="decimal" className="font-mono" {...bind("amount")} /></Field>
        <Field label="Reason" error={errors.memo}><TextInput {...bind("memo")} /></Field>
      </div>
      <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500"><Paperclip className="size-3.5" /> For cash advances use Advances &amp; Reimbursements instead.</p>
    </Modal>
  );
}

/** Moving a load to another contractor: the person is picked by hand and "Yes, change it" is ticked. Nothing changes on a guess. */
function MoveDialog({ s, drivers, onClose }: { s: SRow; drivers: Person[]; onClose: () => void }) {
  const [driverId, setDriverId] = useState("");
  const [sure, setSure] = useState(false);
  const [pending, start] = useTransition();
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={`Move ${s.load?.loadNumber} to another driver`} description={`Now paid to ${s.driver.name}`} size="md"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={pending || !driverId || !sure} onClick={() => start(async () => { const r = await moveLoadToDriver({ loadId: s.loadId!, driverId, confirm: true }); if (r.ok) { toast.success(r.message); onClose(); } else toast.error(r.error); })}>{pending && <Loader2 className="animate-spin" />} Move</Button></>}>
      <div className="space-y-4">
        <Field label="Pay this load to">
          <NativeSelect value={driverId} onChange={(e) => setDriverId(e.target.value)}>
            <option value="">Pick the driver…</option>
            {drivers.filter((d) => d.id !== s.driverId).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </NativeSelect>
        </Field>
        <label className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <input type="checkbox" className="size-4" checked={sure} onChange={(e) => setSure(e.target.checked)} />
          Yes, change it — move {s.load?.loadNumber} from {s.driver.name} to {drivers.find((d) => d.id === driverId)?.name ?? "the driver I picked"}
        </label>
      </div>
    </Modal>
  );
}
