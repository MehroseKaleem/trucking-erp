"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";

type Mark = { label: string; page: number; x: number; y: number; selected: boolean };

/**
 * Shows a page of the hiring form; clicking puts the selected field there.
 * Positions are PDF points from the bottom-left, the same numbers used when the form is filled and signed.
 */
export function PdfPlacer({ source, page, onPageCount, marks, onPlace }: { source: File | string | null; page: number; onPageCount: (n: number) => void; marks: Mark[]; onPlace: (x: number, y: number) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [scale, setScale] = useState(1);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!source) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const bytes = typeof source === "string" ? new Uint8Array(await (await fetch(source)).arrayBuffer()) : new Uint8Array(await source.arrayBuffer());
        const { getDocumentProxy } = await import("unpdf");
        const pdf = await getDocumentProxy(bytes);
        onPageCount(pdf.numPages);
        const p = await pdf.getPage(Math.min(page, pdf.numPages));
        const base = p.getViewport({ scale: 1 });
        const s = Math.min(1.4, 720 / base.width);
        const vp = p.getViewport({ scale: s });
        const c = canvas.current;
        if (!c || cancelled) return;
        c.width = vp.width;
        c.height = vp.height;
        await p.render({ canvasContext: c.getContext("2d")!, viewport: vp, canvas: c } as never).promise;
        if (!cancelled) { setScale(s); setSize({ w: base.width, h: base.height }); }
      } catch {
        if (!cancelled) setError("This PDF can't be shown here. Type the positions in the boxes instead.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [source, page, onPageCount]);

  if (!source) return <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">Choose the PDF form to place fields by clicking.</p>;
  return (
    <div className="relative inline-block max-w-full overflow-auto rounded-lg border border-slate-300 bg-slate-100">
      {loading && <Loader2 className="absolute top-3 left-3 size-5 animate-spin text-slate-500" />}
      {error && <p className="p-4 text-sm text-orange-700">{error}</p>}
      <canvas
        ref={canvas}
        className="block cursor-crosshair"
        onClick={(e) => {
          if (!size) return;
          const r = e.currentTarget.getBoundingClientRect();
          const x = ((e.clientX - r.left) * (e.currentTarget.width / r.width)) / scale;
          const yTop = ((e.clientY - r.top) * (e.currentTarget.height / r.height)) / scale;
          onPlace(Math.round(x), Math.round(size.h - yTop));
        }}
      />
      {size && marks.filter((m) => m.page === page).map((m, i) => (
        <span key={i} className={`pointer-events-none absolute -translate-y-full rounded px-1 text-[10px] font-semibold ${m.selected ? "bg-blue-600 text-white" : "bg-amber-300 text-slate-900"}`} style={{ left: m.x * scale, top: (size.h - m.y) * scale }}>
          {m.label}
        </span>
      ))}
    </div>
  );
}
