import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { usHolidays } from "@/lib/holidays";
import { PrintDoc } from "../doc";

export const metadata = { title: "Payment calendar" };

/** Printable calendar of pay days (drivers, dispatchers, monthly contractors) and US holidays. */
export default async function PayCalendar({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  await requireUser("settlements:view");
  const sp = await searchParams;
  const year = sp.year && /^\d{4}$/.test(sp.year) ? Number(sp.year) : new Date().getFullYear();
  const periods = await db.payPeriod.findMany({ where: { OR: [{ payDate: { gte: new Date(`${year}-01-01`), lt: new Date(`${year + 1}-01-01`) } }, { dispatcherPayDate: { gte: new Date(`${year}-01-01`), lt: new Date(`${year + 1}-01-01`) } }] } });
  const events = new Map<string, string[]>();
  const add = (d: string, t: string) => events.set(d, [...(events.get(d) ?? []), t]);
  periods.forEach((p) => { add(p.payDate.toISOString().slice(0, 10), "Driver pay"); add(p.dispatcherPayDate.toISOString().slice(0, 10), "Dispatcher pay"); });
  for (let m = 1; m <= 12; m++) add(`${year}-${String(m).padStart(2, "0")}-01`, "Contractor pay");
  usHolidays(year).forEach((h) => add(h.date, h.name));
  const months = Array.from({ length: 12 }, (_, i) => i);
  return (
    <PrintDoc title="Payment Calendar" number={String(year)} wide auto={false}>
      <div className="mt-6 grid grid-cols-3 gap-4">
        {months.map((m) => {
          const first = new Date(Date.UTC(year, m, 1));
          const days = new Date(Date.UTC(year, m + 1, 0)).getUTCDate();
          const lead = (first.getUTCDay() + 6) % 7; // Monday first
          return (
            <div key={m} className="break-inside-avoid rounded border border-slate-300 p-2">
              <p className="mb-1 text-center text-xs font-bold">{first.toLocaleDateString("en-US", { month: "long", timeZone: "UTC" })}</p>
              <div className="grid grid-cols-7 gap-px text-center text-[9px]">
                {["M", "T", "W", "T", "F", "S", "S"].map((x, i) => <span key={i} className="font-bold text-slate-500">{x}</span>)}
                {Array.from({ length: lead }, (_, i) => <span key={`b${i}`} />)}
                {Array.from({ length: days }, (_, i) => {
                  const ds = `${year}-${String(m + 1).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`;
                  const ev = events.get(ds);
                  return <span key={ds} title={ev?.join(", ")} className={ev ? (ev.some((e) => e.includes("pay")) ? "rounded bg-emerald-200 font-bold" : "rounded bg-orange-200") : ""}>{i + 1}</span>;
                })}
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-4 text-xs"><span className="rounded bg-emerald-200 px-1">green</span> = pay day · <span className="rounded bg-orange-200 px-1">orange</span> = US holiday</p>
      <ul className="mt-3 columns-2 text-xs">
        {[...events.entries()].sort().map(([d, e]) => <li key={d}>{d}: {e.join(", ")}</li>)}
      </ul>
    </PrintDoc>
  );
}
