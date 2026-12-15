"use client";

import { usePathname } from "next/navigation";
import { NAV } from "@/components/shell/nav";

const ITEMS = NAV.flatMap((s) => s.items);

/** Small lime mono label above page titles, e.g. "// 02 / Loads" (numbered by menu position). */
export function Eyebrow() {
  const pathname = usePathname();
  const i = ITEMS.findIndex((it) => pathname === it.href || pathname.startsWith(it.href + "/"));
  if (i < 0) return null;
  return (
    <p className="mb-2 font-mono text-[11px] tracking-[0.18em] text-lime uppercase">
      {"// "}
      {String(i + 1).padStart(2, "0")} / {ITEMS[i].label}
    </p>
  );
}
