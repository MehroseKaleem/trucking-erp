import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { fmtDate, fmtDay } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { LINE_KIND_LABEL } from "@/lib/pay-schedule";
import { Line, PrintDoc } from "../../doc";

export const metadata = { title: "Pay Statement" };

export default async function StatementPrint({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const st = await db.payStatement.findUnique({
    where: { id },
    include: { driver: true, dispatcher: true, teamMember: true, lines: { orderBy: { sortOrder: "asc" } } },
  });
  if (!st) notFound();
  const mine = user.role === "DRIVER" ? st.driverId === user.driverId : user.role === "DISPATCHER" ? st.dispatcherId === user.dispatcherId : false;
  if (!can(user.role, "settlements:view") && !mine) redirect("/");
  const person = st.driver ?? st.dispatcher ?? st.teamMember;
  const kind = st.payeeType === "DRIVER" ? "Driver" : st.payeeType === "DISPATCHER" ? "Dispatcher" : "Contractor";
  const company = await db.company.findFirst();
  const statusLabel = { PENDING_APPROVAL: "Pending approval", APPROVED: "Approved, not yet paid", PAID: `Paid ${fmtDate(st.paidAt)} · ${st.paymentRef}` }[st.status];
  const earnings = st.lines.filter((l) => l.amountCents >= 0 && l.kind !== "REIMBURSEMENT");
  const reimb = st.lines.filter((l) => l.kind === "REIMBURSEMENT");
  const minus = st.lines.filter((l) => l.amountCents < 0);
  const sum = (ls: typeof st.lines) => ls.reduce((s, l) => s + l.amountCents, 0);

  return (
    <PrintDoc title="Pay Statement" number={st.number}>
      <section className="mt-6 grid grid-cols-2 gap-6">
        <div>
          <p className="text-xs font-bold tracking-wider text-slate-500 uppercase">Pay to</p>
          <p className="text-base font-semibold">{person?.name}</p>
          {person && "address" in person && person.address && <p>{person.address}</p>}
          <p>{kind} · 1099 contractor (no tax withheld)</p>
          {st.driver && <p>CDL {st.driver.cdlNumber}</p>}
        </div>
        <div className="text-right">
          <p className="text-xs font-bold tracking-wider text-slate-500 uppercase">Pay week / period</p>
          <p className="font-mono">{fmtDay(st.periodStart)} – {fmtDay(st.periodEnd)}</p>
          <p className="mt-2 text-xs font-bold tracking-wider text-slate-500 uppercase">Pay date</p>
          <p className="font-mono">{fmtDay(st.payDate)}</p>
          <p className="mt-2 text-xs font-bold tracking-wider text-slate-500 uppercase">Status</p>
          <p>{statusLabel}</p>
        </div>
      </section>

      <table className="mt-6 w-full">
        <thead>
          <tr className="border-b border-slate-300 text-left text-xs tracking-wider text-slate-500 uppercase">
            <th className="py-2">Line</th><th className="py-2">Description</th><th className="py-2 text-right">Rate</th><th className="py-2 text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {st.lines.map((l) => (
            <tr key={l.id} className="border-b border-slate-100">
              <td className="py-2 text-slate-500">{LINE_KIND_LABEL[l.kind] ?? l.kind}</td>
              <td className="py-2">{l.description}{l.quantity != null ? ` (${Number(l.quantity)} h)` : ""}</td>
              <td className="py-2 text-right text-slate-500">{l.rateText ?? ""}</td>
              <td className="py-2 text-right font-mono">{formatMoney(l.amountCents)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <section className="mt-6 ml-auto w-80">
        <Line label="Earnings" value={formatMoney(sum(earnings))} />
        {reimb.length > 0 && <Line label="Reimbursements (100%)" value={formatMoney(sum(reimb))} />}
        {minus.length > 0 && <Line label="Cash advance repayments" value={formatMoney(sum(minus))} />}
        <Line label="Net payout" value={formatMoney(st.netCents)} strong />
      </section>
      {st.notes && <p className="mt-6 text-xs text-slate-600">{st.notes}</p>}
      <p className="mt-10 text-xs text-slate-500">Fuel, tolls, insurance and truck costs are paid by the company and are not taken out of this pay. Paid statements are final; corrections appear on a later statement.</p>

      {st.finalPayment && (
        <section className="mt-10 break-before-page border-t-2 border-slate-900 pt-8">
          <h2 className="text-xl font-bold uppercase">Notice of final payment</h2>
          <p className="mt-6">Date: {fmtDay(st.payDate)}</p>
          <p className="mt-4">To: {person?.name}</p>
          <p className="mt-6 leading-relaxed">
            This notice confirms that statement {st.number} in the amount of <b>{formatMoney(st.netCents)}</b> is the final payment from {company?.name} for all work through {fmtDay(st.periodEnd)}.
            {person && "endDate" in person && person.endDate ? ` Your last day with the company was ${fmtDay(person.endDate)}.` : ""}
          </p>
          <p className="mt-16">______________________________<br />{company?.name}</p>
        </section>
      )}
    </PrintDoc>
  );
}
