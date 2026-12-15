import { CountUp } from "@/components/fx/count-up";
import { Eyebrow } from "./eyebrow";

export function PageHeader({
  title,
  meta,
  actions,
}: {
  title: string;
  meta?: React.ReactNode[];
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <Eyebrow />
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 md:text-[28px]">{title}</h1>
        {meta && (
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-slate-500">
            {meta.map((m, i) => (
              <span key={i} className="flex items-center gap-2">
                {i > 0 && <span className="text-slate-300">·</span>}
                {m}
              </span>
            ))}
          </p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 sm:justify-end">{actions}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  sub,
  icon,
  valueClass,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  icon?: React.ReactNode;
  valueClass?: string;
}) {
  return (
    <div data-tilt="7" className="group rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.3)]">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm text-slate-600">{label}</p>
        {icon && <span className="text-slate-400 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:scale-110">{icon}</span>}
      </div>
      <p className={`mt-2 font-mono text-2xl font-bold tracking-tight text-slate-900 md:text-[28px] ${valueClass ?? ""}`}>{typeof value === "string" || typeof value === "number" ? <CountUp text={String(value)} /> : value}</p>
      {sub && <div className="mt-2 text-sm text-slate-500">{sub}</div>}
    </div>
  );
}

export function EmptyState({ children }: { children: React.ReactNode }) {
  return <div className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-sm text-slate-400">{children}</div>;
}

export { TableCard } from "./table-card";

export function Th({ children, className = "" }: { children?: React.ReactNode; className?: string }) {
  return (
    <th className={`bg-slate-50 px-5 py-4 text-left align-middle text-xs font-bold tracking-wider whitespace-normal text-slate-600 uppercase ${className}`}>
      {children}
    </th>
  );
}

export function Td({ children, className = "" }: { children?: React.ReactNode; className?: string }) {
  return <td className={`border-t border-slate-100 px-5 py-4 align-middle text-sm ${className}`}>{children}</td>;
}
