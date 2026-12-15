import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import { PrintDoc } from "../../doc";

export const metadata = { title: "Year-end 1099 report" };

export default async function Print1099({ params }: { params: Promise<{ year: string }> }) {
  await requireUser("settlements:pay");
  const { year } = await params;
  const y = /^\d{4}$/.test(year) ? Number(year) : new Date().getFullYear();
  const st = await db.payStatement.findMany({
    where: { status: "PAID", payDate: { gte: new Date(`${y}-01-01T00:00:00Z`), lt: new Date(`${y + 1}-01-01T00:00:00Z`) } },
    include: { driver: { select: { name: true, taxId: true, address: true } }, dispatcher: { select: { name: true, taxId: true, address: true } }, teamMember: { select: { name: true, taxId: true, address: true } } },
  });
  const m = new Map<string, { name: string; taxId: string | null; address: string | null; cents: number }>();
  for (const s of st) {
    const p = s.driver ?? s.dispatcher ?? s.teamMember;
    if (!p) continue;
    const k = `${s.payeeType}-${p.name}`;
    const cur = m.get(k) ?? { name: p.name, taxId: p.taxId, address: p.address, cents: 0 };
    cur.cents += s.netCents - s.reimbursementCents;
    m.set(k, cur);
  }
  const rows = [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <PrintDoc title="1099 Report" number={String(y)} auto={false}>
      <table className="mt-6 w-full">
        <thead><tr className="border-b border-slate-300 text-left text-xs text-slate-500 uppercase"><th className="py-2">Contractor</th><th className="py-2">Address</th><th className="py-2">Tax ID (W-9)</th><th className="py-2 text-right">Total paid</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} className="border-b border-slate-100"><td className="py-2 font-semibold">{r.name}</td><td className="py-2">{r.address ?? ""}</td><td className="py-2 font-mono">{r.taxId ?? "MISSING"}</td><td className="py-2 text-right font-mono">{formatMoney(r.cents)}</td></tr>
          ))}
          <tr className="font-bold"><td className="py-2" colSpan={3}>Total</td><td className="py-2 text-right font-mono">{formatMoney(rows.reduce((s, r) => s + r.cents, 0))}</td></tr>
        </tbody>
      </table>
      <p className="mt-4 text-xs text-slate-500">Net pay on paid statements by pay date, less reimbursements.</p>
    </PrintDoc>
  );
}
