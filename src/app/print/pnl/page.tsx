import { Fragment } from "react";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { todayInCompanyTz } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { getMoneyLines, pnlRows, type MoneyLine } from "@/lib/ledger";
import { NO_OWNER, lineShares, loadShares, splitAmount } from "@/lib/owners";
import { PrintDoc } from "../doc";

export const metadata = { title: "Profit & Loss" };

const isDay = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Company P&L — always the whole business. Optional columns by owner, truck or truck pair; columns always add up to the total. */
export default async function PnlPrint({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; cols?: string }> }) {
  await requireUser("reports:view");
  const sp = await searchParams;
  const today = todayInCompanyTz();
  const range = { from: isDay(sp.from) ? sp.from! : `${today.slice(0, 4)}-01-01`, to: isDay(sp.to) ? sp.to! : today };
  const cols = sp.cols === "owners" || sp.cols === "pairs" || sp.cols === "trucks" ? sp.cols : null;
  const { lines } = await getMoneyLines(range);
  const pnl = pnlRows(lines);

  let columns: { key: string; label: string }[] = [];
  const cell = new Map<string, number>(); // `${rowKey}|${col}`
  const add = (l: MoneyLine, col: string, cents: number) => {
    const k = `${l.section}|${l.row}|${col}`;
    cell.set(k, (cell.get(k) ?? 0) + cents);
  };
  if (cols === "owners") {
    const [shares, owners] = await Promise.all([loadShares(), db.owner.findMany({ orderBy: { name: "asc" } })]);
    for (const l of lines) for (const [o, c] of splitAmount(l.amountCents, lineShares(shares, l))) add(l, o, c);
    columns = [...owners.filter((o) => [...cell.keys()].some((k) => k.endsWith(`|${o.id}`))).map((o) => ({ key: o.id, label: o.name })), { key: NO_OWNER, label: "No owner assigned" }];
  } else if (cols) {
    const [trucks, trailers, pairs] = await Promise.all([db.truck.findMany({ orderBy: { unitNumber: "asc" } }), db.trailer.findMany({ orderBy: { unitNumber: "asc" } }), db.truckPair.findMany({ include: { truckA: true, truckB: true } })]);
    const pairOf = new Map<string, string>();
    pairs.forEach((p) => { pairOf.set(p.truckAId, p.id); pairOf.set(p.truckBId, p.id); });
    for (const l of lines) {
      const col = l.truckId ? (cols === "pairs" ? pairOf.get(l.truckId) ?? "other" : l.truckId) : l.trailerId ? (cols === "pairs" ? "other" : `tr-${l.trailerId}`) : "none";
      add(l, col, l.amountCents);
    }
    columns = cols === "pairs"
      ? [...pairs.map((p) => ({ key: p.id, label: `#${p.truckA.unitNumber} / #${p.truckB.unitNumber}` })), { key: "other", label: "Other trucks & trailers" }, { key: "none", label: "No unit (company)" }]
      : [...trucks.map((t) => ({ key: t.id, label: `Unit ${t.unitNumber}` })), ...trailers.map((t) => ({ key: `tr-${t.id}`, label: t.unitNumber })), { key: "none", label: "No unit (company)" }];
    columns = columns.filter((c) => [...cell.keys()].some((k) => k.endsWith(`|${c.key}`)));
  }
  const v = (row: { section: string; row: string }, col: string) => cell.get(`${row.section}|${row.row}|${col}`) ?? 0;
  const netOf = (col: string) => pnl.rows.reduce((s, r) => s + (r.section === "REVENUE" ? 1 : -1) * v(r, col), 0);
  const title = cols === "owners" ? "Company P&L by owner" : cols === "pairs" ? "Company P&L by truck pair" : cols === "trucks" ? "Company P&L by truck" : "Company P&L";

  return (
    <PrintDoc title={title} number={`${range.from} – ${range.to}`} wide={!!cols} auto={false}>
      <div className="mt-6 overflow-x-auto print:overflow-visible">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-slate-300 text-left text-slate-500 uppercase">
            <th className="py-2">Item</th>
            <th className="py-2 text-right">Company total</th>
            {columns.map((c) => <th key={c.key} className="py-2 pl-3 text-right">{c.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {(["REVENUE", "COST"] as const).map((sec) => (
            <Fragment key={sec}>
              <tr><td colSpan={2 + columns.length} className="pt-4 pb-1 font-bold uppercase text-slate-500">{sec === "REVENUE" ? "Revenue" : "Costs"}</td></tr>
              {pnl.rows.filter((r) => r.section === sec).map((r) => (
                <tr key={`${sec}-${r.row}`} className="border-b border-slate-100">
                  <td className="py-1.5">{r.row}</td>
                  <td className="py-1.5 text-right font-mono">{formatMoney(r.cents)}</td>
                  {columns.map((c) => <td key={c.key} className="py-1.5 pl-3 text-right font-mono">{formatMoney(v(r, c.key))}</td>)}
                </tr>
              ))}
            </Fragment>
          ))}
          <tr className="border-t-2 border-slate-900 text-sm font-bold">
            <td className="py-2">Profit or loss</td>
            <td className="py-2 text-right font-mono">{formatMoney(pnl.net)}</td>
            {columns.map((c) => <td key={c.key} className="py-2 pl-3 text-right font-mono">{formatMoney(netOf(c.key))}</td>)}
          </tr>
        </tbody>
      </table>
      </div>
      {cols && <p className="mt-3 text-xs text-slate-500">The columns add up to the company total. {cols === "owners" ? "Lines with no owner (or owners under 100%) are under “No owner assigned”." : ""}</p>}
    </PrintDoc>
  );
}
