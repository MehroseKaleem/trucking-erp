"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { ExternalLink, Minus, Plus, Printer, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type ViewDoc = { id: string; name: string; mimeType: string | null };

const Ctx = createContext<{ open: (d: ViewDoc) => void; close: () => void; current: ViewDoc | null }>({ open: () => {}, close: () => {}, current: null });

/** Open a paper beside the page: right half on a computer, bottom half on a phone. */
export function useDocViewer() {
  return useContext(Ctx);
}

export function DocViewerProvider({ children }: { children: React.ReactNode }) {
  const [current, setCurrent] = useState<ViewDoc | null>(null);
  const open = useCallback((d: ViewDoc) => setCurrent(d), []);
  const close = useCallback(() => setCurrent(null), []);
  useEffect(() => {
    // Make room for the panel so the page stays usable beside it.
    document.documentElement.classList.toggle("doc-panel-open", !!current);
  }, [current]);
  return (
    <Ctx.Provider value={{ open, close, current }}>
      {children}
      {current && <DocPanel doc={current} onClose={close} />}
    </Ctx.Provider>
  );
}

export function DocPanel({ doc, onClose, inline }: { doc: ViewDoc; onClose?: () => void; inline?: boolean }) {
  const [zoom, setZoom] = useState(1);
  const src = `/api/documents/${doc.id}`;
  const isImage = doc.mimeType?.startsWith("image/");
  return (
    <div
      className={cn(
        "flex flex-col bg-white shadow-2xl ring-1 ring-slate-300",
        inline ? "h-full min-h-[420px] rounded-xl" : "fixed inset-x-0 bottom-0 z-[60] h-[50dvh] md:inset-y-0 md:right-0 md:left-auto md:h-dvh md:w-1/2",
      )}
      role="dialog"
      aria-label={`Paper: ${doc.name}`}
    >
      <div className="flex shrink-0 items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
        <p className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-900">{doc.name}</p>
        {isImage && (
          <>
            <button className="rounded p-1.5 text-slate-500 hover:bg-slate-200" onClick={() => setZoom((z) => Math.max(0.25, z - 0.25))} aria-label="Zoom out"><Minus className="size-4" /></button>
            <span className="w-10 text-center font-mono text-xs text-slate-500">{Math.round(zoom * 100)}%</span>
            <button className="rounded p-1.5 text-slate-500 hover:bg-slate-200" onClick={() => setZoom((z) => Math.min(4, z + 0.25))} aria-label="Zoom in"><Plus className="size-4" /></button>
          </>
        )}
        <a href={src} target="_blank" rel="noreferrer" className="rounded p-1.5 text-slate-500 hover:bg-slate-200" title="Open in a new tab (print, zoom, turn pages)"><ExternalLink className="size-4" /></a>
        <a href={src} target="_blank" rel="noreferrer" className="rounded p-1.5 text-slate-500 hover:bg-slate-200" title="Print"><Printer className="size-4" /></a>
        {onClose && <button className="rounded p-1.5 text-slate-500 hover:bg-slate-200" onClick={onClose} aria-label="Close paper"><X className="size-4" /></button>}
      </div>
      <div className="min-h-0 flex-1 overflow-auto bg-slate-100">
        {isImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={doc.name} style={{ width: `${zoom * 100}%` }} className="mx-auto block max-w-none" />
        ) : (
          <iframe src={`${src}#toolbar=1&view=FitH`} title={doc.name} className="h-full w-full" />
        )}
      </div>
    </div>
  );
}
