"use client";

import { useEffect, useState } from "react";

/** Print / Save as PDF, with a Portrait or Landscape choice for every printed paper. */
export function PrintButton({ auto = true }: { auto?: boolean }) {
  const [orientation, setOrientation] = useState<"portrait" | "landscape">("portrait");
  useEffect(() => {
    let el = document.getElementById("print-orientation") as HTMLStyleElement | null;
    if (!el) {
      el = document.createElement("style");
      el.id = "print-orientation";
      document.head.appendChild(el);
    }
    el.textContent = `@page { size: letter ${orientation}; margin: 0.5in; }`;
  }, [orientation]);
  useEffect(() => {
    if (!auto) return;
    const t = setTimeout(() => window.print(), 500);
    return () => clearTimeout(t);
  }, [auto]);
  return (
    <div className="flex items-center gap-2 print:hidden">
      <select value={orientation} onChange={(e) => setOrientation(e.target.value as "portrait")} className="rounded-md border border-slate-300 px-2 py-2 text-sm" aria-label="Page orientation">
        <option value="portrait">Portrait</option>
        <option value="landscape">Landscape</option>
      </select>
      <button onClick={() => window.print()} className="rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white">
        Print / Save as PDF
      </button>
    </div>
  );
}
