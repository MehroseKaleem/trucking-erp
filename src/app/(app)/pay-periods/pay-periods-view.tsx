"use client";

import { useTransition } from "react";
import { Loader2, Plus, Printer } from "lucide-react";
import { toast } from "sonner";
import { PageHeader, TableCard, Td, Th } from "@/components/common/page-header";
import { Button } from "@/components/ui/button";
import { addPayWeeks, updatePayPeriod } from "@/app/actions/pay-periods";
import { fmtDay, todayInCompanyTz } from "@/lib/dates";
import { usHolidays } from "@/lib/holidays";

type P = { id: string; weekStart: string; weekEnd: string; payDate: string; dispatcherPayDate: string };
const d = (s: string) => fmtDay(new Date(`${s}T00:00:00Z`));
const dow = (s: string) => new Date(`${s}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });

export function PayPeriodsView({ periods, canEdit }: { periods: P[]; canEdit: boolean }) {
  const [pending, start] = useTransition();
  const year = Number(todayInCompanyTz().slice(0, 4));
  const holidays = [...usHolidays(year), ...usHolidays(year + 1)];
  const holidayOn = (s: string) => holidays.find((h) => h.date === s)?.name;
  const run = (p: Promise<{ ok: boolean; message?: string; error?: string }>) => start(async () => { const r = await p; if (r.ok) toast.success(r.message); else toast.error(r.error); });
  return (
    <>
      <PageHeader
        title="Pay Periods & Payment Calendar"
        meta={["Mon–Sun weeks", "Drivers: Wednesday 10 days after the week ends", "Dispatchers: the next Wednesday"]}
        actions={<>
          <a href={`/print/pay-calendar?year=${year}`} target="_blank" rel="noreferrer"><Button variant="outline" className="h-11 gap-2"><Printer className="size-4" /> Payment calendar</Button></a>
          {canEdit && <Button className="h-11 gap-2" disabled={pending} onClick={() => run(addPayWeeks(8))}>{pending ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Add 8 weeks</Button>}
        </>}
      />
      <TableCard>
        <table className="w-full min-w-[800px]">
          <thead><tr><Th>Pay week</Th><Th>Driver pay date</Th><Th>Dispatcher pay date</Th><Th>Holiday note</Th></tr></thead>
          <tbody>
            {periods.length === 0 && <tr><td colSpan={4} className="py-10 text-center text-sm text-slate-400">No weeks yet. Click “Add 8 weeks”.</td></tr>}
            {periods.map((p) => {
              const h = holidayOn(p.payDate) ?? holidayOn(p.dispatcherPayDate);
              return (
                <tr key={p.id}>
                  <Td className="font-mono">{d(p.weekStart)} – {d(p.weekEnd)}</Td>
                  <Td>{canEdit ? <input type="date" defaultValue={p.payDate} onBlur={(e) => e.target.value !== p.payDate && run(updatePayPeriod(p.id, { payDate: e.target.value }))} className="rounded border border-slate-200 px-2 py-1 font-mono text-sm" /> : <span className="font-mono">{d(p.payDate)}</span>} <span className="text-xs text-slate-500">{dow(p.payDate)}</span></Td>
                  <Td>{canEdit ? <input type="date" defaultValue={p.dispatcherPayDate} onBlur={(e) => e.target.value !== p.dispatcherPayDate && run(updatePayPeriod(p.id, { dispatcherPayDate: e.target.value }))} className="rounded border border-slate-200 px-2 py-1 font-mono text-sm" /> : <span className="font-mono">{d(p.dispatcherPayDate)}</span>} <span className="text-xs text-slate-500">{dow(p.dispatcherPayDate)}</span></Td>
                  <Td className="text-sm text-orange-700">{h ? `${h} — consider moving the pay date` : ""}</Td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableCard>
    </>
  );
}
