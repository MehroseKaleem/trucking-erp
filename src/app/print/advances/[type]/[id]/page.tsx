import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { fmtDay } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { PrintDoc } from "../../../doc";

export const metadata = { title: "Cash advance statement" };

/** Every advance, every repayment, and the balance still owed — for one person. */
export default async function AdvanceStatement({ params }: { params: Promise<{ type: string; id: string }> }) {
  await requireUser("advances:view");
  const { type, id } = await params;
  const where = type === "DRIVER" ? { driverId: id } : type === "DISPATCHER" ? { dispatcherId: id } : { teamMemberId: id };
  const person = type === "DRIVER" ? await db.driver.findUnique({ where: { id }, select: { name: true } }) : type === "DISPATCHER" ? await db.dispatcher.findUnique({ where: { id }, select: { name: true } }) : await db.teamMember.findUnique({ where: { id }, select: { name: true } });
  if (!person) notFound();
  const advances = await db.advance.findMany({ where: { ...where, kind: "ADVANCE", voided: false }, orderBy: { date: "asc" }, include: { lines: { include: { statement: { select: { number: true, payDate: true, status: true } } } } } });
  type Ev = { date: Date; text: string; plus: number; minus: number };
  const events: Ev[] = [];
  for (const a of advances) {
    events.push({ date: a.date, text: `Advance (${a.method}${a.reference ? ` #${a.reference}` : ""})${a.note ? ` — ${a.note}` : ""}`, plus: a.amountCents, minus: 0 });
    for (const l of a.lines) events.push({ date: l.statement.payDate ?? a.date, text: `Repayment on ${l.statement.number}${l.statement.status === "PAID" ? "" : " (not paid yet)"}`, plus: 0, minus: Math.abs(l.amountCents) });
  }
  events.sort((x, y) => x.date.getTime() - y.date.getTime());
  let bal = 0;
  return (
    <PrintDoc title="Cash Advance Statement" number={person.name}>
      <table className="mt-6 w-full">
        <thead><tr className="border-b border-slate-300 text-left text-xs text-slate-500 uppercase"><th className="py-2">Date</th><th className="py-2">What</th><th className="py-2 text-right">Advance</th><th className="py-2 text-right">Paid back</th><th className="py-2 text-right">Balance</th></tr></thead>
        <tbody>
          {events.map((e, i) => {
            bal += e.plus - e.minus;
            return <tr key={i} className="border-b border-slate-100"><td className="py-2 font-mono">{fmtDay(e.date)}</td><td className="py-2">{e.text}</td><td className="py-2 text-right font-mono">{e.plus ? formatMoney(e.plus) : ""}</td><td className="py-2 text-right font-mono">{e.minus ? formatMoney(e.minus) : ""}</td><td className="py-2 text-right font-mono">{formatMoney(bal)}</td></tr>;
          })}
          <tr className="font-bold"><td className="py-3" colSpan={4}>Still owed</td><td className="py-3 text-right font-mono">{formatMoney(bal)}</td></tr>
        </tbody>
      </table>
    </PrintDoc>
  );
}
