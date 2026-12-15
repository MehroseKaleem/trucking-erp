"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FilterSelect } from "@/components/common/form";
import { cn } from "@/lib/utils";

const PERIODS = [
  { v: "MTD", label: "MTD" },
  { v: "QTD", label: "QTD" },
  { v: "YTD", label: "YTD" },
  { v: "ALL", label: "All Time" },
];

export function DashboardFilters({
  trucks,
  dispatchers,
}: {
  trucks: { id: string; unitNumber: string }[];
  dispatchers: { id: string; name: string }[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const period = params.get("period") ?? "MTD";

  const set = (k: string, v: string) => {
    const p = new URLSearchParams(params);
    if (v) p.set(k, v);
    else p.delete(k);
    router.replace(`${pathname}?${p.toString()}`, { scroll: false });
  };

  return (
    <>
      <div className="flex h-11 items-center rounded-lg border border-slate-200 bg-slate-100 p-1">
        {PERIODS.map((p) => (
          <button
            key={p.v}
            onClick={() => set("period", p.v === "MTD" ? "" : p.v)}
            className={cn("h-full rounded-md px-3 text-[15px]", period === p.v ? "bg-white font-medium text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900")}
          >
            {p.label}
          </button>
        ))}
      </div>
      <FilterSelect className="w-44" value={params.get("unit") ?? ""} onChange={(e) => set("unit", e.target.value)}>
        <option value="">All Power Units</option>
        {trucks.map((t) => (
          <option key={t.id} value={t.id}>Unit {t.unitNumber}</option>
        ))}
      </FilterSelect>
      <FilterSelect className="w-44" value={params.get("dispatcher") ?? ""} onChange={(e) => set("dispatcher", e.target.value)}>
        <option value="">All Dispatchers</option>
        {dispatchers.map((d) => (
          <option key={d.id} value={d.id}>{d.name}</option>
        ))}
      </FilterSelect>
    </>
  );
}
