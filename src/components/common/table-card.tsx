"use client";

import { useLayoutEffect, useRef } from "react";

/**
 * White bordered card around a wide table. Desktop: scrolls sideways inside itself.
 * Phone: rows become stacked cards; each cell is labelled with its column header.
 */
export function TableCard({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const label = () => {
      const heads = [...root.querySelectorAll("thead th")].map((th) => th.textContent?.trim() ?? "");
      root.querySelectorAll("tbody tr").forEach((tr) => {
        [...tr.children].forEach((td, i) => {
          if (!td.hasAttribute("colspan")) td.setAttribute("data-label", heads[i] ?? "");
        });
      });
    };
    label();
    // Rows change when filters/search update — keep labels in sync.
    const mo = new MutationObserver(label);
    mo.observe(root, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, []);

  return (
    <div ref={ref} className="table-cards overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="scroll-x">{children}</div>
    </div>
  );
}

/** Same phone card layout for a table that lives inside its own card (no extra border). */
export function CardTable({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const label = () => {
      const heads = [...root.querySelectorAll("thead th")].map((th) => th.textContent?.trim() ?? "");
      root.querySelectorAll("tbody tr").forEach((tr) => [...tr.children].forEach((td, i) => !td.hasAttribute("colspan") && td.setAttribute("data-label", heads[i] ?? "")));
    };
    label();
    const mo = new MutationObserver(label);
    mo.observe(root, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, []);
  return (
    <div ref={ref} className="table-cards scroll-x">
      {children}
    </div>
  );
}
