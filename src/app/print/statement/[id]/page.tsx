import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { fmtDate, fmtDay } from "@/lib/dates";
import { formatDeduction, formatMoney } from "@/lib/money";
import { payTermsLabel } from "@/lib/pay";
import { Line, PrintDoc } from "../../doc";

export const metadata = { title: "Driver Settlement Statement" };

export default async function StatementPrint({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("settlements:view");
  const { id } = await params;
  const st = await db.payStatement.findUnique({
    where: { id },
    include: {
      driver: true,
      settlements: { include: { load: { include: { stops: { orderBy: { sequence: "asc" } } } } }, orderBy: { createdAt: "asc" } },
    },
  });
  if (!st) notFound();
  const statusLabel = {
    PENDING_APPROVAL: "Pending approval",
    APPROVED: "Approved, not yet paid",
    PAID: `Paid ${fmtDate(st.paidAt)} · ${st.paymentRef}`,
  }[st.status];

  return (
    <PrintDoc title="Settlement Statement" number={st.number}>
      <section className="mt-6 grid grid-cols-2 gap-6">
        <div>
          <p className="text-xs font-bold tracking-wider text-slate-500 uppercase">Pay to</p>
          <p className="text-base font-semibold">{st.driver.name}</p>
          <p>
            {st.driver.taxClass === "W2" ? "W-2 Company Driver" : "1099 Contractor"} · CDL {st.driver.cdlNumber}
          </p>
          <p>Pay terms: {payTermsLabel(st.driver).main}</p>
        </div>
        <div className="text-right">
          <p className="text-xs font-bold tracking-wider text-slate-500 uppercase">Pay period</p>
          <p className="font-mono">
            {fmtDay(st.periodStart)} – {fmtDay(st.periodEnd)}
          </p>
          <p className="mt-2 text-xs font-bold tracking-wider text-slate-500 uppercase">Status</p>
          <p>{statusLabel}</p>
        </div>
      </section>

      <table className="mt-6 w-full">
        <thead>
          <tr className="border-b border-slate-300 text-left text-xs tracking-wider text-slate-500 uppercase">
            <th className="py-2">Load</th>
            <th className="py-2">Lane</th>
            <th className="py-2">Delivered</th>
            <th className="py-2 text-right">Miles</th>
            <th className="py-2 text-right">Rate</th>
            <th className="py-2 text-right">Gross</th>
          </tr>
        </thead>
        <tbody>
          {st.settlements.map((s) => (
            <tr key={s.id} className="border-b border-slate-100">
              <td className="py-2 font-mono">{s.load?.loadNumber ?? "Adjustment"}</td>
              <td className="py-2">
                {s.load
                  ? `${s.load.stops[0]?.city}, ${s.load.stops[0]?.state} → ${s.load.stops.at(-1)?.city}, ${s.load.stops.at(-1)?.state}`
                  : s.memo}
              </td>
              <td className="py-2 font-mono">{fmtDate(s.load?.deliveredAt)}</td>
              <td className="py-2 text-right font-mono">{s.isAdjustment ? "—" : s.miles}</td>
              <td className="py-2 text-right">{s.isAdjustment ? "—" : payTermsLabel(s).main}</td>
              <td className="py-2 text-right font-mono">{formatMoney(s.grossCents)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <section className="mt-6 ml-auto w-80">
        <Line label="Line-haul gross" value={formatMoney(st.grossCents)} />
        {st.bonusCents > 0 && <Line label="Safety / on-time bonus" value={formatMoney(st.bonusCents)} />}
        {st.reimbursementCents > 0 && <Line label="Reimbursements" value={formatMoney(st.reimbursementCents)} />}
        {st.loadAdvanceCents > 0 && <Line label="Load fuel advances" value={formatDeduction(st.loadAdvanceCents)} />}
        {st.fuelCardCents > 0 && <Line label="Fuel card" value={formatDeduction(st.fuelCardCents)} />}
        {st.cashAdvanceCents > 0 && <Line label="Cash advances" value={formatDeduction(st.cashAdvanceCents)} />}
        {st.otherDeductCents > 0 && <Line label="Insurance / escrow / other" value={formatDeduction(st.otherDeductCents)} />}
        <Line label="Net payout" value={formatMoney(st.netCents)} strong />
      </section>
      <p className="mt-10 text-xs text-slate-500">
        Paid statements are final. Any corrections appear as adjustments on a later statement.
      </p>
    </PrintDoc>
  );
}
