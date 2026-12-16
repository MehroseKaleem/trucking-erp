"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Download, Printer } from "lucide-react";
import type { AuditLog, Role } from "@prisma/client";
import { PageHeader, StatCard, TableCard, Td, Th } from "@/components/common/page-header";
import { FilterSelect, SearchInput, TextInput } from "@/components/common/form";
import { Button } from "@/components/ui/button";
import { downloadCsv } from "@/components/loads/load-utils";
import { ROLE_LABEL } from "@/lib/permissions";
import { fmtDateTime, todayInCompanyTz } from "@/lib/dates";
import { formatMoney, formatNumber } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { Report } from "@/lib/reports";
import { TripEstimator } from "./estimator";

type Weekly = { weekStart: string; weekEnd: string; revenue: number; costs: number; net: number; payDate: string; dispatcherPayDate: string }[];
type ByLoad = { id: string; loadNumber: string; customer: string; unit: string | null; miles: number; revenue: number; costs: number; net: number }[];

type AuditData = {
  rows: (AuditLog & { user: { name: string; role: Role } | null })[];
  total: number;
  page: number;
  pages: number;
  users: { id: string; name: string }[];
};

const perMile = (cents: number, miles: number) => (miles ? `$${(cents / miles / 100).toFixed(2)}/mi` : "—");
const pct = (part: number, whole: number) => (whole ? `${((part / whole) * 100).toFixed(1)}%` : "—");
const dollars = (c: number) => (c / 100).toFixed(2);

const AUDIT_GROUPS = [
  ["LOAD", "Loads & dispatch"], ["SETTLEMENT", "Driver settlements"], ["STATEMENT", "Payroll statements"], ["INVOICE", "Invoices & AR"],
  ["DRIVER", "Drivers"], ["TRUCK", "Trucks"], ["TRAILER", "Trailers"], ["EXPENSE", "Expenses"], ["FUEL", "Fuel"], ["MAINTENANCE", "Maintenance"],
  ["DOCUMENT", "Documents"], ["CUSTOMER", "Customers"], ["DISPATCHER", "Dispatchers"], ["USER", "Users & sign-ins"], ["COMPANY", "Settings"],
  ["DUPLICATE", "Saved anyway (possible duplicates)"], ["ADVANCE", "Advances & reimbursements"], ["OWNER", "Owners"], ["POLICY", "Insurance policies"], ["TASK", "Tasks & reminders"], ["CHECK", "Needs checking"], ["PAPER", "Paper checks"],
] as const;

export function ReportsView({
  tab, range, report, audit, canAudit, canExport, weekly, byLoad,
}: { tab: "pnl" | "fleet" | "audit" | "weekly" | "loads" | "estimator"; range: { from: string; to: string }; report: Report | null; audit: AuditData | null; canAudit: boolean; canExport: boolean; weekly: Weekly | null; byLoad: ByLoad | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const setParams = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    router.replace(`${pathname}?${p.toString()}`, { scroll: false });
  };
  const today = todayInCompanyTz();
  const presets = [
    { label: "MTD", from: `${today.slice(0, 7)}-01` },
    { label: "QTD", from: `${today.slice(0, 5)}${String(Math.floor((Number(today.slice(5, 7)) - 1) / 3) * 3 + 1).padStart(2, "0")}-01` },
    { label: "YTD", from: `${today.slice(0, 4)}-01-01` },
    { label: "12 Mo", from: `${Number(today.slice(0, 4)) - 1}${today.slice(4, 8)}01` },
  ];

  const tabs = [
    { k: "pnl", label: "Profit & Loss" },
    { k: "fleet", label: "Fleet, Drivers & Lanes" },
    { k: "weekly", label: "Weekly P&L (pay week)" },
    { k: "loads", label: "Profit by load" },
    { k: "estimator", label: "Trip profit estimator" },
    ...(canAudit ? [{ k: "audit", label: "Audit Log" }] : []),
  ];

  return (
    <>
      <PageHeader
        title="Reports & Analytics"
        meta={["True Profitability After Driver Pay", "Audit Trail"]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex h-11 items-center rounded-lg border border-slate-200 bg-slate-100 p-1">
              {presets.map((p) => (
                <button
                  key={p.label}
                  onClick={() => setParams({ from: p.from, to: today, page: undefined })}
                  className={cn("h-full rounded-md px-3 text-sm", range.from === p.from && range.to === today ? "bg-white font-medium text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900")}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <TextInput type="date" className="h-11 w-40 bg-white" value={range.from} max={range.to} onChange={(e) => e.target.value && setParams({ from: e.target.value, page: undefined })} aria-label="From" />
            <span className="text-slate-400">–</span>
            <TextInput type="date" className="h-11 w-40 bg-white" value={range.to} min={range.from} onChange={(e) => e.target.value && setParams({ to: e.target.value, page: undefined })} aria-label="To" />
          </div>
        }
      />

      <div className="mb-6 flex h-11 w-fit max-w-full items-center overflow-x-auto rounded-lg border border-slate-200 bg-slate-100 p-1">
        {tabs.map((t) => (
          <button key={t.k} onClick={() => setParams({ tab: t.k === "pnl" ? undefined : t.k, page: undefined })} className={cn("h-full shrink-0 rounded-md px-4 text-[15px] whitespace-nowrap", tab === t.k ? "bg-white font-medium text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900")}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === "pnl" && report && <PnL r={report} canExport={canExport} />}
      {tab === "fleet" && report && <Fleet r={report} canExport={canExport} />}
      {tab === "weekly" && weekly && (
        <TableCard>
          <table className="w-full min-w-[800px] text-sm">
            <thead><tr><Th>Pay week</Th><Th>Driver pay date</Th><Th>Dispatcher pay date</Th><Th className="text-right">Revenue</Th><Th className="text-right">Costs</Th><Th className="text-right">Profit</Th></tr></thead>
            <tbody>{weekly.map((w) => <tr key={w.weekStart}><Td className="font-mono">{w.weekStart} – {w.weekEnd}</Td><Td className="font-mono">{w.payDate}</Td><Td className="font-mono">{w.dispatcherPayDate}</Td><Td className="text-right font-mono">{formatMoney(w.revenue)}</Td><Td className="text-right font-mono">{formatMoney(w.costs)}</Td><Td className={cn("text-right font-mono font-bold", w.net < 0 ? "text-red-600" : "text-emerald-700")}>{formatMoney(w.net)}</Td></tr>)}</tbody>
          </table>
        </TableCard>
      )}
      {tab === "loads" && byLoad && (
        <TableCard>
          <table className="w-full min-w-[800px] text-sm">
            <thead><tr><Th>Load</Th><Th>Customer</Th><Th>Unit</Th><Th className="text-right">Miles</Th><Th className="text-right">Revenue</Th><Th className="text-right">Costs on this load</Th><Th className="text-right">Profit</Th></tr></thead>
            <tbody>{byLoad.map((l) => <tr key={l.id}><Td className="font-mono font-bold"><Link href={`/loads?open=${l.id}`} className="hover:underline">{l.loadNumber}</Link></Td><Td>{l.customer}</Td><Td>{l.unit ? `Unit ${l.unit}` : "—"}</Td><Td className="text-right font-mono">{formatNumber(l.miles)}</Td><Td className="text-right font-mono">{formatMoney(l.revenue)}</Td><Td className="text-right font-mono">{formatMoney(l.costs)}</Td><Td className={cn("text-right font-mono font-bold", l.net < 0 ? "text-red-600" : "text-emerald-700")}>{formatMoney(l.net)}</Td></tr>)}</tbody>
          </table>
          <p className="p-3 text-xs text-slate-500">Costs = driver pay, dispatcher pay and any expense tagged with the load (e.g. factoring fee).</p>
        </TableCard>
      )}
      {tab === "estimator" && <TripEstimator />}
      {tab === "audit" && audit && <Audit a={audit} params={params} setParams={setParams} canExport={canExport} range={range} />}
    </>
  );
}

function ExportBtn({ onClick }: { onClick: () => void }) {
  return (
    <Button variant="outline" size="sm" className="gap-1.5" onClick={onClick}>
      <Download className="size-3.5" /> CSV
    </Button>
  );
}

function Section({ title, sub, action, children }: { title: string; sub?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="mb-6 min-w-0">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-bold text-slate-900">{title}</h2>
          {sub && <p className="text-sm text-slate-500">{sub}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function PnL({ r, canExport }: { r: Report; canExport: boolean }) {
  const s = r.summary;
  const q = `from=${r.range.from}&to=${r.range.to}`;
  return (
    <>
      <div className="mb-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Revenue (loads + extra pay)" value={formatMoney(s.revenue)} sub={`${s.loads} loads · ${formatNumber(s.totalMiles)} mi · ${perMile(s.revenue, s.totalMiles)}`} />
        <StatCard label="Driver, Dispatcher & Contractor Pay" value={formatMoney(s.driverPay + s.commission + s.contractorPay)} sub={`${pct(s.driverPay + s.commission + s.contractorPay, s.revenue)} of revenue`} />
        <StatCard label="Operating Expenses" value={formatMoney(s.opex)} sub={`${perMile(s.opex, s.totalMiles)} cost per mile`} />
        <StatCard label="Net Operating Profit" value={formatMoney(s.net)} valueClass={s.net >= 0 ? "text-emerald-600" : "text-red-600"} sub={`${pct(s.net, s.revenue)} margin · same number as the Dashboard`} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.1fr_1fr]">
        <Section
          title="Profit & Loss Statement"
          sub={`Loads picked up ${r.range.from} to ${r.range.to}; pay lines by pay date; expenses dated in the same range`}
          action={
            <div className="flex flex-wrap gap-2">
              <a href={`/print/pnl?${q}`} target="_blank" rel="noreferrer"><Button variant="outline" size="sm" className="gap-1.5"><Printer className="size-3.5" /> Print / PDF</Button></a>
              <a href={`/print/pnl?${q}&cols=owners`} target="_blank" rel="noreferrer"><Button variant="outline" size="sm">By owner</Button></a>
              <a href={`/print/pnl?${q}&cols=pairs`} target="_blank" rel="noreferrer"><Button variant="outline" size="sm">By truck pair</Button></a>
              <a href={`/print/pnl?${q}&cols=trucks`} target="_blank" rel="noreferrer"><Button variant="outline" size="sm">By truck</Button></a>
              {canExport && <ExportBtn onClick={() => downloadCsv(`pnl-${r.range.from}-to-${r.range.to}.csv`, ["Line", "Amount"], [...r.pnl.rows.map((x) => [x.row, dollars(x.section === "REVENUE" ? x.cents : -x.cents)]), ["Net operating profit", dollars(s.net)]])} />}
            </div>
          }
        >
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-bold tracking-wider text-slate-500 uppercase"><th className="pb-2" /><th className="pb-2 pl-4 text-right">Amount</th><th className="pb-2 pl-4 text-right">Per mile</th><th className="pb-2 pl-4 text-right">% Rev</th></tr>
              </thead>
              <tbody>
                {r.pnl.rows.filter((x) => x.section === "REVENUE").map((x) => <PLine key={x.row} label={x.row} cents={x.cents} miles={s.totalMiles} rev={s.revenue} />)}
                <PLine label="Total revenue" cents={r.pnl.revenue} strong miles={s.totalMiles} rev={s.revenue} />
                {r.pnl.rows.filter((x) => x.section === "COST").map((x) => <PLine key={x.row} label={x.row} cents={x.cents} neg miles={s.totalMiles} rev={s.revenue} sub={x.row === "Driver pay" && s.estimatedPay ? `incl. ${formatMoney(s.estimatedPay)} estimated on undelivered loads` : undefined} />)}
                <PLine label="Total costs" cents={r.pnl.costs} strong neg miles={s.totalMiles} rev={s.revenue} />
                <PLine label="Net operating profit" cents={s.net} strong miles={s.totalMiles} rev={s.revenue} />
              </tbody>
            </table>
            </div>
            <p className="mt-3 text-xs text-slate-500">The Dashboard shows this same Net Operating Profit. The owner P&amp;L splits these same lines by owner.</p>
          </div>
        </Section>

        <Section
          title="Monthly Trend"
          action={canExport && (
            <ExportBtn onClick={() => downloadCsv(`monthly-${r.range.from}-to-${r.range.to}.csv`, ["Month", "Loads", "Revenue", "Pay", "Expenses", "Net"], r.monthly.map((m) => [m.month, m.loads, dollars(m.revenue), dollars(m.driverPay), dollars(m.expenses), dollars(m.net)]))} />
          )}
        >
          <TableCard>
            <table className="w-full min-w-[560px] text-sm">
              <thead><tr><Th>Month</Th><Th className="text-right">Loads</Th><Th className="text-right">Revenue</Th><Th className="text-right">Pay</Th><Th className="text-right">Expenses</Th><Th className="text-right">Net</Th></tr></thead>
              <tbody>
                {r.monthly.length === 0 && <tr><td colSpan={6} className="py-10 text-center text-slate-400">No activity in this range.</td></tr>}
                {r.monthly.map((m) => (
                  <tr key={m.month}>
                    <Td className="font-mono whitespace-nowrap">{m.month}</Td>
                    <Td className="text-right font-mono">{m.loads}</Td>
                    <Td className="text-right font-mono">{formatMoney(m.revenue)}</Td>
                    <Td className="text-right font-mono">{formatMoney(m.driverPay)}</Td>
                    <Td className="text-right font-mono">{formatMoney(m.expenses)}</Td>
                    <Td className={cn("text-right font-mono font-bold", m.net < 0 ? "text-red-600" : "text-emerald-700")}>{formatMoney(m.net)}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableCard>
        </Section>
      </div>
    </>
  );
}

function PLine({ label, cents, strong, neg, sub, miles, rev }: { label: string; cents: number; strong?: boolean; neg?: boolean; sub?: string; miles: number; rev: number }) {
  return (
    <tr className={cn("border-t border-slate-100", strong && "border-t-2 border-slate-300 font-bold")}>
      <td className={cn("py-2.5", !strong && neg && "pl-4")}>
        {label}
        {sub && <span className="ml-2 text-xs font-normal text-slate-500">{sub}</span>}
      </td>
      <td className={cn("py-2.5 pl-4 text-right font-mono whitespace-nowrap", neg && "text-red-600", strong && cents < 0 && "text-red-600")}>{neg ? `(${formatMoney(cents)})` : formatMoney(cents)}</td>
      <td className="py-2.5 pl-4 text-right font-mono whitespace-nowrap text-slate-500">{perMile(cents, miles)}</td>
      <td className="py-2.5 pl-4 text-right font-mono whitespace-nowrap text-slate-500">{pct(cents, rev)}</td>
    </tr>
  );
}

function Fleet({ r, canExport }: { r: Report; canExport: boolean }) {
  const f = `${r.range.from}-to-${r.range.to}`;
  return (
    <>
      <Section
        title="Profitability by Power Unit"
        sub="Revenue minus driver & dispatcher pay and every cost tied to the truck (fuel, repairs, payments, insurance share …)"
        action={canExport && <ExportBtn onClick={() => downloadCsv(`trucks-${f}.csv`, ["Unit", "Loads", "Miles", "Revenue", "Rev/mi", "Driver pay", "Fuel", "Repairs", "Other", "Contribution"], r.byTruck.map((t) => [t.unit, t.loads, t.miles, dollars(t.revenue), t.miles ? (t.revenue / t.miles / 100).toFixed(2) : "", dollars(t.driverPay), dollars(t.fuel), dollars(t.repairs), dollars(t.other), dollars(t.contribution)]))} />}
      >
        <TableCard>
          <table className="w-full min-w-[960px] text-sm">
            <thead><tr><Th>Unit</Th><Th className="text-right">Loads</Th><Th className="text-right">Miles</Th><Th className="text-right">Revenue</Th><Th className="text-right">Rev / mi</Th><Th className="text-right">Driver Pay</Th><Th className="text-right">Fuel</Th><Th className="text-right">Repairs</Th><Th className="text-right">Other</Th><Th className="text-right">Contribution</Th></tr></thead>
            <tbody>
              {r.byTruck.length === 0 && <tr><td colSpan={10} className="py-10 text-center text-slate-400">No data.</td></tr>}
              {r.byTruck.map((t) => (
                <tr key={t.id}>
                  <Td className="font-mono font-bold">Unit {t.unit}</Td>
                  <Td className="text-right font-mono">{t.loads}</Td>
                  <Td className="text-right font-mono">{formatNumber(t.miles)}</Td>
                  <Td className="text-right font-mono">{formatMoney(t.revenue)}</Td>
                  <Td className="text-right font-mono text-slate-500">{perMile(t.revenue, t.miles)}</Td>
                  <Td className="text-right font-mono">{formatMoney(t.driverPay)}</Td>
                  <Td className="text-right font-mono">{formatMoney(t.fuel)}</Td>
                  <Td className="text-right font-mono">{formatMoney(t.repairs)}</Td>
                  <Td className="text-right font-mono">{formatMoney(t.other)}</Td>
                  <Td className={cn("text-right font-mono font-bold", t.contribution < 0 ? "text-red-600" : "text-emerald-700")}>{formatMoney(t.contribution)}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableCard>
      </Section>

      {r.byPair.length > 0 && (
        <Section title="Profit by Truck Pair" sub="Pair totals first, then each truck; trucks not in a pair under “Other trucks”">
          <TableCard>
            <table className="w-full min-w-[800px] text-sm">
              <thead><tr><Th>Pair / truck</Th><Th className="text-right">Loads</Th><Th className="text-right">Revenue</Th><Th className="text-right">Driver & dispatch pay</Th><Th className="text-right">Fuel</Th><Th className="text-right">Repairs</Th><Th className="text-right">Other</Th><Th className="text-right">Profit</Th></tr></thead>
              <tbody>
                {r.byPair.map((g) => (
                  <PairGroup key={g.name} g={g} />
                ))}
              </tbody>
            </table>
          </TableCard>
        </Section>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <Section title="Driver Productivity" action={canExport && <ExportBtn onClick={() => downloadCsv(`drivers-${f}.csv`, ["Driver", "Loads", "Miles", "Loaded miles", "Revenue", "Driver pay", "Pay % of revenue"], r.byDriver.map((d) => [d.name, d.loads, d.miles, d.loadedMiles, dollars(d.revenue), dollars(d.pay), d.revenue ? ((d.pay / d.revenue) * 100).toFixed(1) : ""]))} />}>
          <TableCard>
            <table className="w-full min-w-[560px] text-sm">
              <thead><tr><Th>Driver</Th><Th className="text-right">Loads</Th><Th className="text-right">Miles</Th><Th className="text-right">Revenue</Th><Th className="text-right">Pay</Th><Th className="text-right">Pay %</Th></tr></thead>
              <tbody>
                {r.byDriver.map((d) => (
                  <tr key={d.id}>
                    <Td className="font-semibold">{d.name}</Td>
                    <Td className="text-right font-mono">{d.loads}</Td>
                    <Td className="text-right font-mono">{formatNumber(d.miles)}</Td>
                    <Td className="text-right font-mono">{formatMoney(d.revenue)}</Td>
                    <Td className="text-right font-mono">{formatMoney(d.pay)}</Td>
                    <Td className="text-right font-mono text-slate-500">{pct(d.pay, d.revenue)}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableCard>
        </Section>

        <Section title="Revenue by Customer" action={canExport && <ExportBtn onClick={() => downloadCsv(`customers-${f}.csv`, ["Customer", "Loads", "Revenue", "Rate/mi", "Margin after driver pay", "Open AR"], r.byCustomer.map((c) => [c.name, c.loads, dollars(c.revenue), c.miles ? (c.revenue / c.miles / 100).toFixed(2) : "", dollars(c.margin), dollars(c.arBalance)]))} />}>
          <TableCard>
            <table className="w-full min-w-[560px] text-sm">
              <thead><tr><Th>Customer</Th><Th className="text-right">Loads</Th><Th className="text-right">Revenue</Th><Th className="text-right">Rate / mi</Th><Th className="text-right">Open AR</Th></tr></thead>
              <tbody>
                {r.byCustomer.map((c) => (
                  <tr key={c.id}>
                    <Td className="font-semibold">{c.name}</Td>
                    <Td className="text-right font-mono">{c.loads}</Td>
                    <Td className="text-right font-mono">{formatMoney(c.revenue)}</Td>
                    <Td className="text-right font-mono text-slate-500">{perMile(c.revenue, c.miles)}</Td>
                    <Td className="text-right font-mono">{formatMoney(c.arBalance)}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableCard>
        </Section>
      </div>

      <Section title="Lane Analysis" sub="Origin state → destination state" action={canExport && <ExportBtn onClick={() => downloadCsv(`lanes-${f}.csv`, ["Lane", "Loads", "Miles", "Revenue", "Rate/mi", "Examples"], r.byLane.map((l) => [l.lane, l.loads, l.miles, dollars(l.revenue), l.miles ? (l.revenue / l.miles / 100).toFixed(2) : "", l.examples]))} />}>
        <TableCard>
          <table className="w-full min-w-[640px] text-sm">
            <thead><tr><Th>Lane</Th><Th>Example Routes</Th><Th className="text-right">Loads</Th><Th className="text-right">Revenue</Th><Th className="text-right">Rate / mi</Th></tr></thead>
            <tbody>
              {r.byLane.map((l) => (
                <tr key={l.lane}>
                  <Td className="font-mono font-bold">{l.lane}</Td>
                  <Td className="text-slate-600">{l.examples}</Td>
                  <Td className="text-right font-mono">{l.loads}</Td>
                  <Td className="text-right font-mono">{formatMoney(l.revenue)}</Td>
                  <Td className="text-right font-mono font-semibold">{perMile(l.revenue, l.miles)}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableCard>
      </Section>
    </>
  );
}

function PairGroup({ g }: { g: Report["byPair"][number] }) {
  const row = (name: string, t: { loads: number; revenue: number; driverPay: number; fuel: number; repairs: number; other: number; contribution: number }, bold?: boolean) => (
    <tr className={cn("border-t border-slate-100", bold && "border-slate-300 font-bold")}>
      <Td className={bold ? "" : "pl-8 text-slate-600"}>{name}</Td>
      <Td className="text-right font-mono">{t.loads}</Td>
      <Td className="text-right font-mono">{formatMoney(t.revenue)}</Td>
      <Td className="text-right font-mono">{formatMoney(t.driverPay)}</Td>
      <Td className="text-right font-mono">{formatMoney(t.fuel)}</Td>
      <Td className="text-right font-mono">{formatMoney(t.repairs)}</Td>
      <Td className="text-right font-mono">{formatMoney(t.other)}</Td>
      <Td className={cn("text-right font-mono", t.contribution < 0 ? "text-red-600" : "text-emerald-700")}>{formatMoney(t.contribution)}</Td>
    </tr>
  );
  return (
    <>
      {row(g.name, g.total, true)}
      {g.units.map((u) => <React.Fragment key={u.id}>{row(`#${u.unit}`, u)}</React.Fragment>)}
    </>
  );
}

function Audit({
  a, params, setParams, canExport, range,
}: { a: AuditData; params: URLSearchParams; setParams: (p: Record<string, string | undefined>) => void; canExport: boolean; range: { from: string; to: string } }) {
  const [q, setQ] = useState(params.get("q") ?? "");
  return (
    <>
      <div className="mb-4 grid gap-3 md:grid-cols-[1fr_220px_220px_auto]">
        <form onSubmit={(e) => { e.preventDefault(); setParams({ q: q || undefined, page: undefined }); }}>
          <SearchInput placeholder="Search log entries (load #, driver, invoice…) and press Enter" value={q} onChange={(e) => setQ(e.target.value)} />
        </form>
        <FilterSelect value={params.get("action") ?? ""} onChange={(e) => setParams({ action: e.target.value || undefined, page: undefined })}>
          <option value="">All Activity</option>
          {AUDIT_GROUPS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </FilterSelect>
        <FilterSelect value={params.get("user") ?? ""} onChange={(e) => setParams({ user: e.target.value || undefined, page: undefined })}>
          <option value="">All Users</option>
          {a.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </FilterSelect>
        {canExport && (
          <Button variant="outline" className="h-11 gap-2" onClick={() => downloadCsv(`audit-log-${range.from}-to-${range.to}-p${a.page}.csv`, ["Time", "User", "Role", "Action", "Record", "Summary"], a.rows.map((r) => [fmtDateTime(r.createdAt), r.user?.name ?? "System", r.user ? ROLE_LABEL[r.user.role] : "", r.action, `${r.entityType}`, r.summary]))}>
            <Download className="size-4" /> CSV
          </Button>
        )}
      </div>
      <TableCard>
        <table className="w-full min-w-[900px] text-sm">
          <thead><tr><Th>When</Th><Th>Who</Th><Th>Action</Th><Th>What happened</Th></tr></thead>
          <tbody>
            {a.rows.length === 0 && <tr><td colSpan={4} className="py-12 text-center text-slate-400">No log entries match.</td></tr>}
            {a.rows.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50/60">
                <Td className="font-mono text-xs whitespace-nowrap text-slate-600">{fmtDateTime(r.createdAt)}</Td>
                <Td className="whitespace-nowrap">
                  <p className="font-medium text-slate-900">{r.user?.name ?? "System"}</p>
                  {r.user && <p className="text-xs text-slate-500">{ROLE_LABEL[r.user.role]}</p>}
                </Td>
                <Td><span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700">{r.action}</span></Td>
                <Td className="text-slate-800">{r.summary}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>
      <div className="mt-4 flex items-center justify-between text-sm text-slate-600">
        <span>{formatNumber(a.total)} entries · page {a.page} of {a.pages}</span>
        <div className="flex gap-2">
          <Link aria-disabled={a.page <= 1} href={`?${new URLSearchParams({ ...Object.fromEntries(params), page: String(a.page - 1) })}`} className={cn("flex items-center gap-1 rounded-md border border-slate-200 bg-white px-3 py-1.5", a.page <= 1 && "pointer-events-none opacity-40")}>
            <ChevronLeft className="size-4" /> Newer
          </Link>
          <Link aria-disabled={a.page >= a.pages} href={`?${new URLSearchParams({ ...Object.fromEntries(params), page: String(a.page + 1) })}`} className={cn("flex items-center gap-1 rounded-md border border-slate-200 bg-white px-3 py-1.5", a.page >= a.pages && "pointer-events-none opacity-40")}>
            Older <ChevronRight className="size-4" />
          </Link>
        </div>
      </div>
    </>
  );
}
