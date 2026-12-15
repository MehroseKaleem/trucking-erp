import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { fmtDay, fmtAppt } from "@/lib/dates";
import { formatMoney, formatNumber } from "@/lib/money";
import { getLists } from "@/lib/lists";
import { labelOf } from "@/lib/list-kinds";
import { CHARGE_TYPES } from "@/lib/catalog";
import { Line, PrintDoc } from "../../doc";

export const metadata = { title: "Freight Invoice" };

export default async function InvoicePrint({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("ar:view");
  const { id } = await params;
  const inv = await db.invoice.findUnique({
    where: { id },
    include: { customer: true, load: { include: { stops: { orderBy: { sequence: "asc" } }, charges: true } } },
  });
  if (!inv) notFound();
  const lists = await getLists();
  const paid = inv.amountCents - inv.balanceCents;

  return (
    <PrintDoc title="Invoice" number={inv.number}>
      <section className="mt-6 grid grid-cols-2 gap-6">
        <div>
          <p className="text-xs font-bold tracking-wider text-slate-500 uppercase">Bill to</p>
          <p className="text-base font-semibold">{inv.recipient ?? inv.customer.name}</p>
          <p>{[inv.customer.city, inv.customer.state].filter(Boolean).join(", ")}</p>
          {inv.customer.mcNumber && <p>MC #{inv.customer.mcNumber}</p>}
          {inv.customer.contactName && <p>Attn: {inv.customer.contactName}</p>}
        </div>
        <div className="text-right">
          <p>
            <span className="text-slate-500">Invoice date:</span> <span className="font-mono">{fmtDay(inv.issueDate)}</span>
          </p>
          <p>
            <span className="text-slate-500">Due date:</span> <span className="font-mono">{fmtDay(inv.dueDate)}</span> (Net{" "}
            {inv.customer.paymentTermsDays})
          </p>
          <p>
            <span className="text-slate-500">Our load #:</span> <span className="font-mono">{inv.load.loadNumber}</span>
          </p>
          {inv.load.brokerLoadNumber && (
            <p>
              <span className="text-slate-500">Your ref #:</span> <span className="font-mono">{inv.load.brokerLoadNumber}</span>
            </p>
          )}
          {inv.load.rateConNumber && (
            <p>
              <span className="text-slate-500">Rate con #:</span> <span className="font-mono">{inv.load.rateConNumber}</span>
            </p>
          )}
        </div>
      </section>

      <p className="mt-6 text-xs font-bold tracking-wider text-slate-500 uppercase">Shipment</p>
      <p>
        {labelOf(lists, "EQUIPMENT_TYPE", inv.load.equipmentType)}{inv.load.commodity ? ` · ${inv.load.commodity}` : ""} · {formatNumber(inv.load.weightLbs)} lbs · {inv.load.totalMiles} mi
      </p>
      <table className="mt-3 w-full">
        <tbody>
          {inv.load.stops.map((s) => (
            <tr key={s.id} className="border-b border-slate-100">
              <td className="py-2 font-semibold">
                {s.type === "PICKUP" ? "Pickup" : "Delivery"} {s.sequence}
              </td>
              <td className="py-2">
                {[s.facilityName, s.city, s.state].filter(Boolean).join(", ")}
              </td>
              <td className="py-2 text-right font-mono">{fmtAppt(s)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <section className="mt-6 ml-auto w-80">
        <Line label="Line-haul freight charges" value={formatMoney(inv.load.rateCents)} />
        {inv.load.charges.map((c) => <Line key={c.id} label={`${CHARGE_TYPES[c.type as keyof typeof CHARGE_TYPES] ?? c.type}${c.note ? ` — ${c.note}` : ""}`} value={formatMoney(c.amountCents)} />)}
        {inv.amountCents !== inv.load.rateCents + inv.load.extrasCents && <Line label="Invoice adjustment" value={formatMoney(inv.amountCents - inv.load.rateCents - inv.load.extrasCents)} />}
        <Line label="Invoice total" value={formatMoney(inv.amountCents)} />
        {paid > 0 && <Line label={inv.factored ? "Paid by the factoring company" : "Payments received"} value={`-${formatMoney(paid)}`} />}
        <Line label="Balance due" value={formatMoney(inv.balanceCents)} strong />
      </section>
      {inv.factored && (
        <p className="mt-8 rounded border border-slate-300 p-3 text-xs">
          NOTICE OF ASSIGNMENT: This invoice has been assigned to our factoring company. Remit payment only as directed on the
          attached notice.
        </p>
      )}
      <p className="mt-8 text-xs text-slate-500">Thank you for your business. Please reference {inv.number} with your payment.</p>
    </PrintDoc>
  );
}
