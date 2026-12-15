import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { fmtDay, todayInCompanyTz } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { addDaysStr, weekStartOf } from "@/lib/pay-schedule";
import { monthLabel } from "@/lib/recurring";
import { getOwnerStatement } from "@/lib/reports";
import { Line, PrintDoc } from "../../doc";

export const metadata = { title: "Owner statement" };

/** Monthly owner P&L + expense bill (?month=yyyy-MM), or the weekly owner statement (?week=yyyy-MM-dd). */
export default async function OwnerPrint({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ month?: string; week?: string }> }) {
  await requireUser("owners:view");
  const { id } = await params;
  const sp = await searchParams;
  const owner = await db.owner.findUnique({ where: { id } });
  if (!owner) notFound();
  const weekly = !!sp.week && /^\d{4}-\d{2}-\d{2}$/.test(sp.week);
  const month = sp.month && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : todayInCompanyTz().slice(0, 7);
  const range = weekly
    ? { from: weekStartOf(sp.week!), to: addDaysStr(weekStartOf(sp.week!), 6) }
    : { from: `${month}-01`, to: new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10) };
  const st = await getOwnerStatement(id, range);
  const units = [...new Set(st.lines.map((l) => l.unit))];
  const costs = st.lines.filter((l) => l.section === "COST");
  const loadsLines = st.lines.filter((l) => l.row === "Load revenue" || l.row.startsWith("Extra pay"));

  return (
    <PrintDoc title={weekly ? "Weekly Owner Statement" : "Owner P&L & Expense Bill"} number={weekly ? `${fmtDay(new Date(`${range.from}T00:00:00Z`))} – ${fmtDay(new Date(`${range.to}T00:00:00Z`))}` : monthLabel(month)} wide auto={false}>
      <section className="mt-6">
        <p className="text-xs font-bold tracking-wider text-slate-500 uppercase">Owner</p>
        <p className="text-base font-semibold">{owner.name}</p>
        {owner.address && <p>{owner.address}</p>}
      </section>

      {weekly ? (
        <>
          <h3 className="mt-6 font-bold">Loads that used your trucks or trailers</h3>
          <table className="mt-2 w-full text-xs">
            <thead><tr className="border-b border-slate-300 text-left text-slate-500 uppercase"><th className="py-2">Date</th><th className="py-2">Unit</th><th className="py-2">Load</th><th className="py-2 text-right">Load amount</th><th className="py-2 text-right">Your %</th><th className="py-2 text-right">Your share</th></tr></thead>
            <tbody>
              {loadsLines.map((l, i) => <tr key={i} className="border-b border-slate-100"><td className="py-1.5 font-mono">{l.date}</td><td className="py-1.5">{l.unit}</td><td className="py-1.5 font-mono">{l.note}{l.row !== "Load revenue" ? " (extra pay)" : ""}</td><td className="py-1.5 text-right font-mono">{formatMoney(l.total)}</td><td className="py-1.5 text-right">{l.pct}%</td><td className="py-1.5 text-right font-mono">{formatMoney(l.share)}</td></tr>)}
              {loadsLines.length === 0 && <tr><td colSpan={6} className="py-4 text-center text-slate-400">No loads this week.</td></tr>}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-slate-500">The rate cons print after this statement in the PDF version.</p>
        </>
      ) : (
        units.map((u) => {
          const ls = st.lines.filter((l) => l.unit === u);
          const rows = [...new Set(ls.map((l) => `${l.section}|${l.row}`))].map((k) => {
            const [section, row] = k.split("|");
            const sub = ls.filter((l) => l.section === section && l.row === row);
            return { section, row, total: sub.reduce((s, l) => s + l.total, 0), share: sub.reduce((s, l) => s + l.share, 0), pct: sub[0]?.pct };
          });
          const net = rows.reduce((s, r) => s + (r.section === "REVENUE" ? r.share : -r.share), 0);
          return (
            <section key={u} className="mt-6">
              <h3 className="font-bold">{u}</h3>
              <table className="mt-2 w-full text-xs">
                <thead><tr className="border-b border-slate-300 text-left text-slate-500 uppercase"><th className="py-2">Item</th><th className="py-2 text-right">{u} total</th><th className="py-2 text-right">Your %</th><th className="py-2 text-right">Your share</th></tr></thead>
                <tbody>
                  {rows.map((r) => <tr key={`${r.section}${r.row}`} className="border-b border-slate-100"><td className="py-1.5">{r.row}</td><td className="py-1.5 text-right font-mono">{r.section === "COST" ? `(${formatMoney(r.total)})` : formatMoney(r.total)}</td><td className="py-1.5 text-right">{r.pct}%</td><td className="py-1.5 text-right font-mono">{r.section === "COST" ? `(${formatMoney(r.share)})` : formatMoney(r.share)}</td></tr>)}
                  <tr className="font-bold"><td className="py-2" colSpan={3}>Profit or loss</td><td className="py-2 text-right font-mono">{formatMoney(net)}</td></tr>
                </tbody>
              </table>
            </section>
          );
        })
      )}

      {!weekly && (
        <section className="mt-8 break-inside-avoid">
          <h3 className="font-bold">Owner expense bill — {monthLabel(month)}</h3>
          <table className="mt-2 w-full text-xs">
            <thead><tr className="border-b border-slate-300 text-left text-slate-500 uppercase"><th className="py-2">Date</th><th className="py-2">Unit</th><th className="py-2">Cost</th><th className="py-2">Detail</th><th className="py-2 text-right">Your share</th></tr></thead>
            <tbody>{costs.map((l, i) => <tr key={i} className="border-b border-slate-100"><td className="py-1.5 font-mono">{l.date}</td><td className="py-1.5">{l.unit}</td><td className="py-1.5">{l.row}</td><td className="py-1.5 text-slate-600">{l.note}</td><td className="py-1.5 text-right font-mono">{formatMoney(l.share)}</td></tr>)}</tbody>
          </table>
        </section>
      )}

      <section className="mt-6 ml-auto w-80">
        <Line label="Your revenue share" value={formatMoney(st.revenue)} />
        <Line label="Your cost share" value={`(${formatMoney(st.costs)})`} />
        <Line label="Your profit or loss" value={formatMoney(st.net)} strong />
      </section>
    </PrintDoc>
  );
}
