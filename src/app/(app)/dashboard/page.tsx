import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, Clock, DollarSign, FileText, Fuel, TrendingUp, ArrowUpRight, Truck, Wrench } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { getDashboard, type Period } from "@/lib/dashboard";
import { getDispatchResources, getLoadRows } from "@/lib/queries";
import { COMPANY_TZ } from "@/lib/dates";
import { formatMoney, formatNumber } from "@/lib/money";
import { PageHeader, StatCard } from "@/components/common/page-header";
import { LOAD_STATUS_BAR } from "@/components/common/status";
import { DashboardFilters } from "./filters";
import { RevenueChart } from "./revenue-chart";
import { ActiveFreight } from "./active-freight";

export const metadata = { title: "Dashboard · Trucking ERP" };

const perMile = (cents: number, miles: number) => (miles ? `$${(cents / miles / 100).toFixed(2)}` : "$0.00");

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; unit?: string; dispatcher?: string; denied?: string }>;
}) {
  const user = await requireUser("dashboard:view");
  const sp = await searchParams;
  const period = (["MTD", "QTD", "YTD", "ALL"].includes(sp.period ?? "") ? sp.period : "MTD") as Period;

  const [d, trucks, dispatchers, loads, resources] = await Promise.all([
    getDashboard({ period, truckId: sp.unit, dispatcherId: sp.dispatcher }),
    db.truck.findMany({ orderBy: { unitNumber: "asc" }, select: { id: true, unitNumber: true } }),
    db.dispatcher.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    getLoadRows("active", 50),
    getDispatchResources(),
  ]);

  const marginPct = d.revenue ? (d.profit / d.revenue) * 100 : 0;
  const maxStatus = Math.max(1, d.totalBooked);
  const maxUnit = Math.max(1, ...d.byUnit.map((u) => u.revenue));

  return (
    <>
      <PageHeader
        title="Executive Fleet Overview"
        meta={["Real-time Ledger Data", "All amounts USD", COMPANY_TZ]}
        actions={
          <Suspense>
            <DashboardFilters trucks={trucks} dispatchers={dispatchers} />
          </Suspense>
        }
      />

      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Gross Freight Revenue"
          icon={<DollarSign className="size-5 text-emerald-500" />}
          value={formatMoney(d.revenue)}
          sub={<span className="font-mono">{perMile(d.revenue, d.loadedMiles)} <span className="font-sans">/ loaded mi</span> · {perMile(d.revenue, d.totalMiles)} <span className="font-sans">/ total mi</span></span>}
        />
        <StatCard
          label="Net Operating Profit"
          icon={<TrendingUp className="size-5 text-emerald-500" />}
          value={formatMoney(d.profit)}
          valueClass={d.profit >= 0 ? "text-emerald-600" : "text-red-600"}
          sub={<span><b className="font-mono text-emerald-600">{marginPct.toFixed(1)}%</b> operating margin · <span className="font-mono">{perMile(d.profit, d.totalMiles)}/mi</span></span>}
        />
        <StatCard
          label="Operating Expenses"
          icon={<ArrowUpRight className="size-5" />}
          value={formatMoney(d.opex)}
          sub={<span><b className="font-mono">{perMile(d.opex, d.totalMiles)}</b> cost / total mile · <span className="font-mono">{formatNumber(d.totalMiles)} total mi</span></span>}
        />
        <StatCard
          label="Fleet Movement"
          icon={<Truck className="size-5 text-blue-500" />}
          value={<span>{d.rolling} <span className="font-sans text-base font-normal text-slate-500">in transit</span> <span className="text-slate-300">/</span> {d.ready} <span className="font-sans text-base font-normal text-slate-500">ready</span></span>}
          sub={<span><b className="font-mono">{d.activeLoads}</b> active loads · <b className="font-mono">{d.totalBooked}</b> total booked</span>}
        />
        <StatCard
          label="Outstanding Invoices (AR)"
          icon={<FileText className="size-5" />}
          value={formatMoney(d.arBalance)}
          sub={d.overdueCount ? <span className="text-red-600">{d.overdueCount} invoice(s) past due</span> : "All invoices current within terms"}
        />
        <StatCard
          label="Pending Driver Settlements"
          icon={<Clock className="size-5" />}
          value={formatMoney(d.settlementsDue)}
          sub={
            d.settlementsDueCount ? (
              <Link href="/settlements" className="hover:underline">{d.settlementsDueCount} due · ready for payroll review &amp; payout</Link>
            ) : (
              "Ready for payroll review & payout"
            )
          }
        />
        <StatCard label="Total Fuel Cost" icon={<Fuel className="size-5" />} value={formatMoney(d.fuel)} sub={<span className="font-mono">{perMile(d.fuel, d.totalMiles)}/mi fuel burn</span>} />
        <StatCard label="Maintenance & Repairs" icon={<Wrench className="size-5" />} value={formatMoney(d.maintenance)} sub="PM services & parts on power units" />
      </div>

      <div className="mt-6 grid gap-5 xl:grid-cols-[1fr_440px]">
        <RevenueChart data={d.chart} />
        <section className="rounded-xl border border-slate-200 bg-white p-5 md:p-7">
          <header className="flex items-start justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Loads by Status</h2>
              <p className="text-sm text-slate-500">Current Pipeline Distribution</p>
            </div>
            <Link href={can(user.role, "dispatch") ? "/dispatch" : "/loads"} className="flex items-center gap-1 text-sm font-medium text-slate-800 hover:underline">
              {can(user.role, "dispatch") ? "Dispatch Board" : "All Loads"} <ArrowRight className="size-4" />
            </Link>
          </header>
          <ul className="mt-5 space-y-4">
            {d.byStatus.map((s) => (
              <li key={s.status}>
                <Link href={`/loads?status=${s.status}`} className="group block">
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-800 group-hover:underline">{s.label}</span>
                    <span className="font-mono font-semibold">{s.count}</span>
                  </div>
                  <div className="mt-1.5 h-1.5 rounded-full bg-slate-100">
                    <div className={`fx-grow-x h-full rounded-full ${LOAD_STATUS_BAR[s.status]}`} style={{ width: `${(s.count / maxStatus) * 100}%` }} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-5 flex justify-between border-t border-slate-100 pt-4 text-sm">
            <span className="text-slate-500">Total Loads in System</span>
            <span className="font-mono font-semibold">{d.totalBooked}</span>
          </div>
        </section>
      </div>

      <div className="mt-6 grid gap-5 xl:grid-cols-[1fr_440px]">
        <ActiveFreight
          loads={loads.filter((l) => !sp.unit || l.truckId === sp.unit)}
          resources={resources}
          perms={{ dispatch: can(user.role, "dispatch"), status: can(user.role, "loads:status"), ar: can(user.role, "ar:edit") }}
        />
        <section className="h-fit rounded-xl border border-slate-200 bg-white p-5 md:p-7">
          <header className="mb-5 flex items-start justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Revenue by Truck</h2>
              <p className="text-sm text-slate-500">Power Unit Contribution</p>
            </div>
            <Link href="/trucks" className="flex items-center gap-1 text-sm font-medium text-slate-800 hover:underline">
              Fleet <ArrowRight className="size-4" />
            </Link>
          </header>
          <ul className="space-y-4">
            {d.byUnit.map((u) => (
              <li key={u.id}>
                <div className="flex items-baseline justify-between text-sm">
                  <span className="text-slate-800">Unit {u.unitNumber}</span>
                  <span className="text-right">
                    <span className="font-mono font-semibold">{formatMoney(u.revenue)}</span>
                    <span className="block font-mono text-xs text-slate-400">{formatNumber(u.miles)} mi</span>
                  </span>
                </div>
                <div className="mt-1 h-1.5 rounded-full bg-slate-100">
                  <div className="fx-grow-x h-full rounded-full bg-lime shadow-[0_0_10px_rgb(212_255_58/0.5)]" style={{ width: `${(u.revenue / maxUnit) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>

    </>
  );
}
