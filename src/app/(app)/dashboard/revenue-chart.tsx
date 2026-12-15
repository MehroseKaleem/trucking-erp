"use client";

import { useState } from "react";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

type Point = { key: string; label: string; revenue: number; expenses: number };

const REV = "#d4ff3a";
const EXP = "#4a524a";

/** Grouped monthly bars: gross revenue vs operating expenses, with hover tooltip and table view. */
export function RevenueChart({ data }: { data: Point[] }) {
  const [hover, setHover] = useState<string | null>(null);
  const [table, setTable] = useState(false);
  const max = Math.max(1, ...data.flatMap((d) => [d.revenue, d.expenses]));
  const active = data.find((d) => d.key === hover);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 md:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Revenue vs Operating Expenses</h2>
          <p className="text-sm text-slate-500">Last 6 Months Performance Breakdown</p>
        </div>
        <div className="flex items-center gap-4 text-sm text-slate-700">
          <span className="flex items-center gap-2"><span className="size-3.5 rounded-sm" style={{ background: REV }} /> Gross Revenue</span>
          <span className="flex items-center gap-2"><span className="size-3.5 rounded-sm" style={{ background: EXP }} /> Expenses</span>
          <button onClick={() => setTable((t) => !t)} className="rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50">
            {table ? "Chart" : "Table"}
          </button>
        </div>
      </div>

      {table ? (
        <div className="scroll-x mt-6">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs font-bold tracking-wider text-slate-500 uppercase">
                <th className="py-2">Month</th><th className="py-2 text-right">Revenue</th><th className="py-2 text-right">Expenses</th><th className="py-2 text-right">Net</th>
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.key} className="border-t border-slate-100 font-mono">
                  <td className="py-2 font-sans">{d.label}</td>
                  <td className="py-2 text-right">{formatMoney(d.revenue)}</td>
                  <td className="py-2 text-right">{formatMoney(d.expenses)}</td>
                  <td className="py-2 text-right">{formatMoney(d.revenue - d.expenses)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative mt-8">
          <div className="flex h-56 items-end gap-3 border-b border-slate-200 sm:gap-6" onMouseLeave={() => setHover(null)}>
            {data.map((d) => (
              <div
                key={d.key}
                className={cn("flex h-full flex-1 items-end justify-center gap-[2px] rounded-t-md px-1", hover === d.key && "bg-slate-50")}
                onMouseEnter={() => setHover(d.key)}
              >
                <div className="fx-grow-y w-full max-w-12 rounded-t-[4px] shadow-[0_0_24px_-4px_rgb(212_255_58/0.5)]" style={{ height: `${(d.revenue / max) * 100}%`, background: REV }} />
                <div className="fx-grow-y w-full max-w-12 rounded-t-[4px]" style={{ height: `${(d.expenses / max) * 100}%`, background: EXP }} />
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-3 sm:gap-6">
            {data.map((d) => (
              <p key={d.key} className="flex-1 text-center text-xs text-slate-600 sm:text-sm">{d.label}</p>
            ))}
          </div>
          {active && (
            <div className="pointer-events-none absolute top-0 right-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
              <p className="font-semibold text-slate-900">{active.label}</p>
              <p className="mt-1 flex justify-between gap-4 text-slate-600">Revenue <span className="font-mono text-slate-900">{formatMoney(active.revenue)}</span></p>
              <p className="flex justify-between gap-4 text-slate-600">Expenses <span className="font-mono text-slate-900">{formatMoney(active.expenses)}</span></p>
              <p className="flex justify-between gap-4 text-slate-600">Net <span className="font-mono text-slate-900">{formatMoney(active.revenue - active.expenses)}</span></p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
