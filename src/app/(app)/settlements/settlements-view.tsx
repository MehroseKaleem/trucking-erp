"use client";

import { useMemo, useState, useTransition } from "react";
import { Download, Loader2, Plus, Printer, Wallet, X } from "lucide-react";
import { toast } from "sonner";
import type { PayMethod, PayStatement, Settlement, StatementStatus, TaxClass } from "@prisma/client";
import { PageHeader, StatCard, TableCard, Td, Th } from "@/components/common/page-header";
import { Field, FilterSelect, NativeSelect, SearchInput, TextInput } from "@/components/common/form";
import { Modal } from "@/components/common/modal";
import { PayDialog } from "@/components/common/pay-dialog";
import { Button } from "@/components/ui/button";
import { useForm } from "@/components/common/use-form";
import { downloadCsv } from "@/components/loads/load-utils";
import {
  approveStatement, cancelStatement, createAdjustment, createStatement, paySettlements, payStatement, type AdjustmentInput, type StatementInput,
} from "@/app/actions/payroll";
import { fmtDate, fmtDay, monthOf, todayInCompanyTz } from "@/lib/dates";
import { dollarsToCents, formatDeduction, formatMoney } from "@/lib/money";
import { payTermsLabel } from "@/lib/pay";
import { cn } from "@/lib/utils";

type SRow = Settlement & {
  lane: string | null;
  load: { loadNumber: string; deliveredAt: Date | null } | null;
  driver: { id: string; name: string; taxClass: TaxClass };
  statement: { number: string; status: StatementStatus } | null;
  paidBy: { name: string } | null;
};
type StRow = PayStatement & { driver: { name: string; taxClass: TaxClass }; _count: { settlements: number } };
type DriverOpt = { id: string; name: string; taxClass: TaxClass; payMethod: PayMethod };

const cls = (t: TaxClass) => (t === "W2" ? "W2" : "1099");
const ST_LABEL: Record<StatementStatus, string> = { PENDING_APPROVAL: "Pending Approval", APPROVED: "Approved", PAID: "Paid" };
const ST_TEXT: Record<StatementStatus, string> = { PENDING_APPROVAL: "text-orange-600", APPROVED: "text-blue-600", PAID: "text-emerald-600" };

export function SettlementsView({
  settlements, statements, drivers, perms,
}: { settlements: SRow[]; statements: StRow[]; drivers: DriverOpt[]; perms: { pay: boolean; create: boolean } }) {
  const payable = settlements.filter((s) => s.status === "DUE" && !s.statementId);
  const [tab, setTab] = useState<"statements" | "loads">(payable.length ? "loads" : "statements");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [driver, setDriver] = useState("");
  const [paying, setPaying] = useState<{ ids: string[] | "ALL_DUE"; title: string; summary: React.ReactNode; amount: number } | null>(null);
  const [payingSt, setPayingSt] = useState<StRow | null>(null);
  const [adjusting, setAdjusting] = useState<SRow | null>(null);
  const [generating, setGenerating] = useState(false);
  const [pending, start] = useTransition();

  const due = settlements.filter((s) => s.status === "DUE");
  const dueTotal = due.reduce((a, s) => a + s.netCents, 0);
  const payableTotal = payable.reduce((a, s) => a + s.netCents, 0);
  const monthKey = todayInCompanyTz().slice(0, 7);
  const paidMonth = settlements.filter((s) => s.status === "PAID" && s.paidAt && monthOf(s.paidAt) === monthKey);
  const paidTotal = settlements.filter((s) => s.status === "PAID").reduce((a, s) => a + s.netCents, 0);
  const openStatements = statements.filter((s) => s.status !== "PAID");

  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    return settlements.filter(
      (s) =>
        (!status || s.status === status) &&
        (!driver || s.driverId === driver) &&
        (!n || [s.driver.name, s.load?.loadNumber, s.paymentRef, s.memo, s.statement?.number].filter(Boolean).join(" ").toLowerCase().includes(n)),
    );
  }, [settlements, q, status, driver]);

  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>) =>
    start(async () => {
      const r = await fn();
      if (r.ok) toast.success(r.message);
      else toast.error(r.error);
    });

  const exportCsv = () =>
    downloadCsv(
      `driver-settlements-${todayInCompanyTz()}.csv`,
      ["Load #", "Driver", "Class", "Delivered", "Miles", "Pay Terms", "Gross", "Advance", "Net", "Status", "Paid Date", "Payment Ref", "Statement", "Memo"],
      rows.map((s) => [
        s.load?.loadNumber ?? "Adjustment", s.driver.name, cls(s.driver.taxClass), fmtDate(s.load?.deliveredAt), s.miles,
        s.isAdjustment ? "Adjustment" : payTermsLabel(s).main, (s.grossCents / 100).toFixed(2), (s.advanceCents / 100).toFixed(2),
        (s.netCents / 100).toFixed(2), s.status === "PAID" ? "Paid" : "Due", fmtDate(s.paidAt), s.paymentRef ?? "", s.statement?.number ?? "", s.memo ?? "",
      ]),
    );

  return (
    <>
      <PageHeader
        title="Driver Settlements & Payroll"
        meta={["Automated Pay Calculation Engine", "W-2 & 1099 Contractor Payout Statements"]}
        actions={
          <>
            <Button variant="outline" className="h-11 gap-2 px-5 text-[15px]" onClick={exportCsv}>
              <Download className="size-4" /> Export CSV
            </Button>
            {perms.pay && (
              <Button
                variant="outline"
                className="h-11 gap-2 border-emerald-300 px-5 text-[15px] text-emerald-700 hover:bg-emerald-50"
                disabled={!payable.length}
                onClick={() =>
                  setPaying({
                    ids: "ALL_DUE",
                    title: "Pay All Due Settlements",
                    amount: payableTotal,
                    summary: <>Pay <b>{payable.length}</b> due settlement{payable.length === 1 ? "" : "s"} to <b>{new Set(payable.map((s) => s.driverId)).size}</b> driver(s), totaling <b className="font-mono">{formatMoney(payableTotal)}</b>. Settlements on open statements are paid from the statement.</>,
                  })
                }
              >
                <Wallet className="size-4" /> Pay All Due ({payable.length})
              </Button>
            )}
            {perms.create && (
              <Button className="h-11 gap-2 px-5 text-[15px]" onClick={() => setGenerating(true)}>
                <Plus className="size-4" /> + Generate New Settlement
              </Button>
            )}
          </>
        }
      />

      <div className="mb-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Driver Pay Due" value={formatMoney(dueTotal)} valueClass="text-orange-600" sub={`${due.length} settlement${due.length === 1 ? "" : "s"} · ${new Set(due.map((s) => s.driverId)).size} driver(s)`} />
        <StatCard label="Paid This Month" value={formatMoney(paidMonth.reduce((a, s) => a + s.netCents, 0))} valueClass="text-emerald-600" sub={`${paidMonth.length} payout${paidMonth.length === 1 ? "" : "s"}`} />
        <StatCard label="Total Paid (All Time)" value={formatMoney(paidTotal)} sub="Net of fuel advances" />
        <StatCard label="Open Statements" value={openStatements.length} sub={`${statements.filter((s) => s.status === "PENDING_APPROVAL").length} waiting for approval`} />
      </div>

      <div className="mb-4 flex h-11 w-fit items-center rounded-lg border border-slate-200 bg-slate-100 p-1">
        {([["statements", `Payroll Statements (${statements.length})`], ["loads", `Load Settlements (${settlements.length})`]] as const).map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} className={cn("h-full rounded-md px-4 text-[15px] whitespace-nowrap", tab === k ? "bg-white font-medium text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900")}>
            {label}
          </button>
        ))}
      </div>

      {tab === "statements" ? (
        <TableCard>
          <table className="w-full min-w-[1100px]">
            <thead>
              <tr>
                <Th>Statement #</Th><Th>Driver &amp; Class</Th><Th>Pay Period</Th><Th>Loads Count</Th>
                <Th className="text-right">Gross Earnings</Th><Th className="text-right">Deductions</Th><Th className="text-right">Net Payout</Th>
                <Th>Status</Th><Th className="text-right">Actions</Th>
              </tr>
            </thead>
            <tbody>
              {statements.length === 0 && <tr><td colSpan={9} className="border-t border-slate-100 py-12 text-center text-sm text-slate-400">No statements yet. Generate one from a driver&apos;s delivered loads.</td></tr>}
              {statements.map((s) => {
                const earnings = s.grossCents + s.bonusCents + s.reimbursementCents;
                const deductions = s.loadAdvanceCents + s.fuelCardCents + s.cashAdvanceCents + s.otherDeductCents;
                return (
                  <tr key={s.id} className="hover:bg-slate-50/60">
                    <Td><span className="font-mono font-bold whitespace-nowrap text-slate-900">{s.number}</span></Td>
                    <Td>
                      <p className="text-slate-900">{s.driver.name}</p>
                      <p className="text-xs text-slate-500">{cls(s.driver.taxClass)}</p>
                    </Td>
                    <Td className="font-mono text-sm whitespace-nowrap text-slate-600">{fmtDay(s.periodStart)} –<br />{fmtDay(s.periodEnd)}</Td>
                    <Td className="font-mono">{s._count.settlements} trip{s._count.settlements === 1 ? "" : "s"}</Td>
                    <Td className="text-right font-mono font-semibold">{formatMoney(earnings)}</Td>
                    <Td className="text-right font-mono text-red-600">{formatDeduction(deductions)}</Td>
                    <Td className="text-right font-mono text-base font-bold text-slate-900">{formatMoney(s.netCents)}</Td>
                    <Td>
                      <p className={cn("text-sm font-semibold", ST_TEXT[s.status])}>{ST_LABEL[s.status]}</p>
                      {s.paymentRef && <p className="font-mono text-xs text-slate-400">{s.paymentRef}</p>}
                    </Td>
                    <Td>
                      <div className="flex items-center justify-end gap-2">
                        {s.status === "PENDING_APPROVAL" && perms.pay && (
                          <button disabled={pending} onClick={() => run(() => approveStatement(s.id))} className="rounded-md bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100">Approve</button>
                        )}
                        {s.status === "APPROVED" && perms.pay && (
                          <button onClick={() => setPayingSt(s)} className="rounded-md bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100">Pay Driver</button>
                        )}
                        {s.status !== "PAID" && perms.create && (
                          <button
                            disabled={pending}
                            onClick={() => window.confirm(`Cancel ${s.number}? Its loads go back to Due.`) && run(() => cancelStatement(s.id))}
                            className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                            aria-label="Cancel statement"
                            title="Cancel statement"
                          >
                            <X className="size-4" />
                          </button>
                        )}
                        <a href={`/print/statement/${s.id}`} target="_blank" className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Print statement" title="Print statement">
                          <Printer className="size-5" />
                        </a>
                      </div>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableCard>
      ) : (
        <>
          <div className="mb-4 grid gap-3 md:grid-cols-[1fr_180px_220px]">
            <SearchInput placeholder="Search load #, driver, payment reference…" value={q} onChange={(e) => setQ(e.target.value)} />
            <FilterSelect value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All Statuses</option>
              <option value="DUE">Due</option>
              <option value="PAID">Paid</option>
            </FilterSelect>
            <FilterSelect value={driver} onChange={(e) => setDriver(e.target.value)}>
              <option value="">All Drivers</option>
              {drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </FilterSelect>
          </div>
          <TableCard>
            <table className="w-full min-w-[1150px]">
              <thead>
                <tr>
                  <Th>Load / Delivered</Th><Th>Driver &amp; Class</Th><Th>Miles</Th><Th>Rate (locked)</Th>
                  <Th className="text-right">Gross</Th><Th className="text-right">Advance</Th><Th className="text-right">Net Pay</Th>
                  <Th>Status</Th><Th className="text-right">Actions</Th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && <tr><td colSpan={9} className="border-t border-slate-100 py-12 text-center text-sm text-slate-400">No settlements match.</td></tr>}
                {rows.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/60">
                    <Td>
                      {s.isAdjustment ? (
                        <>
                          <p className="font-semibold text-purple-700">Adjustment</p>
                          <p className="max-w-[220px] text-xs text-slate-500">{s.memo}</p>
                        </>
                      ) : (
                        <>
                          <p className="font-mono font-bold text-slate-900">{s.load?.loadNumber}</p>
                          <p className="text-xs text-slate-500">{s.lane}</p>
                          <p className="font-mono text-xs text-slate-400">{fmtDate(s.load?.deliveredAt)}</p>
                        </>
                      )}
                    </Td>
                    <Td>
                      <p className="text-slate-900">{s.driver.name}</p>
                      <p className="text-xs text-slate-500">{cls(s.driver.taxClass)}</p>
                    </Td>
                    <Td className="font-mono">{s.isAdjustment ? "—" : `${s.miles} mi`}</Td>
                    <Td className="text-sm">{s.isAdjustment ? "—" : payTermsLabel(s).main}</Td>
                    <Td className="text-right font-mono">{formatMoney(s.grossCents)}</Td>
                    <Td className="text-right font-mono text-red-600">{s.advanceCents ? formatDeduction(s.advanceCents) : <span className="text-slate-300">—</span>}</Td>
                    <Td className={cn("text-right font-mono text-base font-bold", s.netCents < 0 ? "text-red-600" : "text-slate-900")}>{formatMoney(s.netCents)}</Td>
                    <Td>
                      {s.status === "PAID" ? (
                        <>
                          <p className="text-sm font-semibold text-emerald-600">Paid {fmtDate(s.paidAt)}</p>
                          <p className="font-mono text-xs text-slate-400">{s.paymentRef}{s.paidBy ? ` · ${s.paidBy.name}` : ""}</p>
                        </>
                      ) : (
                        <>
                          <p className="text-sm font-semibold text-orange-600">Due</p>
                          {s.statement && <p className="text-xs text-slate-500">On {s.statement.number}</p>}
                        </>
                      )}
                    </Td>
                    <Td>
                      <div className="flex justify-end gap-2">
                        {s.status === "DUE" && !s.statementId && perms.pay && (
                          <button
                            onClick={() =>
                              setPaying({
                                ids: [s.id],
                                title: `Pay ${s.driver.name}`,
                                amount: s.netCents,
                                summary: <>{s.isAdjustment ? "Adjustment" : s.load?.loadNumber} · gross <span className="font-mono">{formatMoney(s.grossCents)}</span>{s.advanceCents ? <> − advance <span className="font-mono">{formatMoney(s.advanceCents)}</span></> : null} = net <b className="font-mono">{formatMoney(s.netCents)}</b></>,
                              })
                            }
                            className="rounded-md bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                          >
                            Pay
                          </button>
                        )}
                        {s.status === "PAID" && perms.create && (
                          <button onClick={() => setAdjusting(s)} className="rounded-md bg-purple-50 px-3 py-1.5 text-xs font-semibold text-purple-700 hover:bg-purple-100">
                            Adjust
                          </button>
                        )}
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableCard>
          <p className="mt-3 text-xs text-slate-500">
            Gross = miles × the driver&apos;s rate locked at dispatch (or % of the load rate). Net = gross − fuel advance on the load. Paid rows are read-only.
          </p>
        </>
      )}

      {paying && (
        <PayDialog title={paying.title} summary={paying.summary} amountLabel={formatMoney(paying.amount)} onPay={(p) => paySettlements(paying.ids, p)} onClose={() => setPaying(null)} />
      )}
      {payingSt && (
        <PayDialog
          title={`Pay ${payingSt.number}`}
          summary={<>{payingSt.driver.name} · {payingSt._count.settlements} load(s) · net payout <b className="font-mono">{formatMoney(payingSt.netCents)}</b></>}
          amountLabel={formatMoney(payingSt.netCents)}
          onPay={(p) => payStatement(payingSt.id, p)}
          onClose={() => setPayingSt(null)}
        />
      )}
      {adjusting && <AdjustDialog s={adjusting} onClose={() => setAdjusting(null)} />}
      {generating && <GenerateDialog drivers={drivers} settlements={settlements} onClose={() => setGenerating(false)} />}
    </>
  );
}

function AdjustDialog({ s, onClose }: { s: SRow; onClose: () => void }) {
  const { bind, errors, pending, submit } = useForm<AdjustmentInput>({ settlementId: s.id, amount: "", memo: "" });
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title="Add Settlement Adjustment"
      description={`${s.driver.name} · ${s.load?.loadNumber ?? "Adjustment"} · paid ${formatMoney(s.netCents)}`}
      size="md"
      footer={
        <>
          <Button variant="outline" className="h-10 px-5" onClick={onClose}>Cancel</Button>
          <Button className="h-10 px-5" disabled={pending} onClick={() => submit(createAdjustment, onClose)}>
            {pending && <Loader2 className="animate-spin" />} Add Adjustment
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
          The paid record stays as it is. This creates a new <b>Due</b> entry for the difference, paid like any other settlement.
        </p>
        <Field label="Adjustment Amount ($)" required error={errors.amount} hint="Positive adds pay (e.g. 45.00 detention). Negative deducts (e.g. -20.00).">
          <TextInput inputMode="decimal" className="font-mono" {...bind("amount")} />
        </Field>
        <Field label="Reason" required error={errors.memo}>
          <TextInput {...bind("memo")} placeholder="Detention pay missed on original settlement" />
        </Field>
      </div>
    </Modal>
  );
}

function GenerateDialog({ drivers, settlements, onClose }: { drivers: DriverOpt[]; settlements: SRow[]; onClose: () => void }) {
  const today = todayInCompanyTz();
  const weekAgo = new Date(new Date(`${today}T12:00:00Z`).getTime() - 7 * 86400000).toISOString().slice(0, 10);
  const { values: v, set, bind, errors, pending, submit } = useForm<StatementInput>({
    driverId: drivers[0]?.id ?? "", periodStart: weekAgo, periodEnd: today, settlementIds: [],
    bonus: "0", reimbursement: "0", fuelCard: "0", cashAdvance: "0", other: "0",
  });
  const driver = drivers.find((d) => d.id === v.driverId);
  const eligible = settlements.filter((s) => s.driverId === v.driverId && s.status === "DUE" && !s.statementId);
  const chosen = eligible.filter((s) => v.settlementIds.includes(s.id));
  const c = (x?: string) => (x ? dollarsToCents(x) || 0 : 0);
  const gross = chosen.reduce((a, s) => a + s.grossCents, 0);
  const advances = chosen.reduce((a, s) => a + s.advanceCents, 0);
  const earnings = gross + c(v.bonus) + c(v.reimbursement);
  const deductions = advances + c(v.fuelCard) + c(v.cashAdvance) + c(v.other);
  const net = earnings - deductions;

  const toggle = (id: string) => set("settlementIds", v.settlementIds.includes(id) ? v.settlementIds.filter((x) => x !== id) : [...v.settlementIds, id]);

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title="Generate Driver Settlement"
      description="Select eligible delivered loads, add reimbursements, and record deductions"
      size="lg"
      footer={
        <>
          <Button variant="outline" className="h-10 px-5" onClick={onClose}>Cancel</Button>
          <Button className="h-10 px-5" disabled={pending || chosen.length === 0} onClick={() => submit(createStatement, onClose)}>
            {pending && <Loader2 className="animate-spin" />} Save &amp; Queue for Approval
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Select Driver" required error={errors.driverId}>
            <NativeSelect value={v.driverId} onChange={(e) => { set("driverId", e.target.value); set("settlementIds", []); }} className="font-semibold">
              {drivers.map((d) => <option key={d.id} value={d.id}>{d.name} ({cls(d.taxClass)} · {payTermsLabel({ payMethod: d.payMethod, payRate: 0 }).sub.toLowerCase()})</option>)}
            </NativeSelect>
          </Field>
          <Field label="Period Start" error={errors.periodStart}><TextInput type="date" {...bind("periodStart")} /></Field>
          <Field label="Period End" error={errors.periodEnd}><TextInput type="date" {...bind("periodEnd")} /></Field>
        </div>

        <div className="border-t border-slate-200 pt-5">
          <p className="mb-3 text-sm font-bold tracking-wide text-slate-800 uppercase">Eligible Unsettled Loads ({eligible.length} available)</p>
          {errors.settlementIds && <p className="mb-2 text-sm text-red-600">{errors.settlementIds}</p>}
          {eligible.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-5 text-center text-sm text-slate-500">
              No unsettled delivered loads found for {driver?.name}. Verify driver assignment and delivery status.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {eligible.map((s) => (
                <label key={s.id} className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-slate-50">
                  <input type="checkbox" className="size-4 accent-slate-900" checked={v.settlementIds.includes(s.id)} onChange={() => toggle(s.id)} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm">
                      <span className="font-mono font-bold">{s.isAdjustment ? "Adjustment" : s.load?.loadNumber}</span>
                      <span className="text-slate-500"> · {s.isAdjustment ? s.memo : s.lane}</span>
                    </p>
                    <p className="text-xs text-slate-500">{s.isAdjustment ? "Correction entry" : `Delivered ${fmtDate(s.load?.deliveredAt)} · ${s.miles} mi · ${payTermsLabel(s).main}`}</p>
                  </div>
                  <div className="text-right font-mono text-sm">
                    <p className="font-semibold">{formatMoney(s.grossCents)}</p>
                    {s.advanceCents > 0 && <p className="text-xs text-red-600">{formatDeduction(s.advanceCents)} adv</p>}
                  </div>
                </label>
              ))}
            </div>
          )}
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="mb-3 text-sm font-bold text-slate-800">ADDITIONAL EARNINGS (+)</p>
            <div className="space-y-3">
              <Field label="Safety / On-Time Bonuses ($)" error={errors.bonus}><TextInput className="bg-white font-mono" inputMode="decimal" {...bind("bonus")} /></Field>
              <Field label="Approved Reimbursements (Tolls/Lumper) ($)" error={errors.reimbursement}><TextInput className="bg-white font-mono" inputMode="decimal" {...bind("reimbursement")} /></Field>
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="mb-3 text-sm font-bold text-slate-800">AUTHORIZED DEDUCTIONS (−)</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Fuel Card ($)" error={errors.fuelCard}><TextInput className="bg-white font-mono" inputMode="decimal" {...bind("fuelCard")} /></Field>
              <Field label="Cash Advances ($)" error={errors.cashAdvance}><TextInput className="bg-white font-mono" inputMode="decimal" {...bind("cashAdvance")} /></Field>
              <Field label="Insurance / Escrow / Other Deductions ($)" error={errors.other} className="sm:col-span-2"><TextInput className="bg-white font-mono" inputMode="decimal" {...bind("other")} /></Field>
            </div>
            {advances > 0 && <p className="mt-2 text-xs text-slate-500">Includes {formatMoney(advances)} in load fuel advances (taken automatically).</p>}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-navy px-6 py-5 text-white">
          <div>
            <p className="text-sm tracking-wide text-slate-300 uppercase">Total Net Settlement</p>
            <p className="text-sm text-slate-300">Gross: {formatMoney(earnings)} · Deductions: {formatDeduction(deductions)}</p>
          </div>
          <p className={cn("font-mono text-3xl font-bold", net < 0 ? "text-red-400" : "text-emerald-400")}>{formatMoney(net)}</p>
        </div>
      </div>
    </Modal>
  );
}
