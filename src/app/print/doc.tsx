import { Logo } from "@/components/common/logo";
import { db } from "@/lib/db";
import { PrintButton } from "./print-button";

/** Letter-size document shell with the company letterhead. */
export async function PrintDoc({ title, number, children, wide, auto = true }: { title: string; number: string; children: React.ReactNode; wide?: boolean; auto?: boolean }) {
  const company = await db.company.findFirst();
  return (
    <main className="min-h-dvh bg-slate-100 py-8 print:bg-white print:py-0">
      <div className={`mx-auto ${wide ? "max-w-[1100px]" : "max-w-[816px]"} bg-white p-10 text-sm text-slate-800 shadow print:max-w-none print:shadow-none`}>
        <header className="flex items-start justify-between border-b-2 border-slate-900 pb-5">
          <div>
            <Logo size={72} className="mb-3" />
            <p className="text-xl font-bold text-slate-900">{company?.name}</p>
            <p className="text-slate-600">{company?.address}</p>
            <p className="text-slate-600">
              USDOT #{company?.dotNumber}
              {company?.mcNumber ? ` · MC #${company.mcNumber}` : ""} · {company?.phone}
            </p>
          </div>
          <div className="text-right">
            <p className="text-2xl font-bold tracking-tight text-slate-900 uppercase">{title}</p>
            <p className="font-mono text-base">{number}</p>
            <div className="mt-3">
              <PrintButton auto={auto} />
            </div>
          </div>
        </header>
        {children}
      </div>
    </main>
  );
}

export function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between py-1.5 ${strong ? "border-t-2 border-slate-900 pt-2 text-base font-bold" : ""}`}>
      <span>{label}</span>
      <span className="font-mono">{value}</span>
    </div>
  );
}
