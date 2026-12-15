"use client";

import { useEffect, useState } from "react";
import { FileSearch, Loader2, X } from "lucide-react";
import { searchPapers, type PaperRow } from "@/app/actions/papers";
import { useDocViewer } from "@/components/common/doc-viewer";
import { SearchInput } from "@/components/common/form";
import { fmtDay } from "@/lib/dates";
import { ENTITY_LABEL } from "@/lib/catalog";

/** "Documents" button on every page: find a paper (rate con, permit, policy …) and open it beside the page. */
export function DocumentsButton({ dark = true }: { dark?: boolean }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<PaperRow[] | null>(null);
  const viewer = useDocViewer();

  useEffect(() => {
    if (!open) return;
    setRows(null);
    const t = setTimeout(() => searchPapers(q).then(setRows).catch(() => setRows([])), 250);
    return () => clearTimeout(t);
  }, [open, q]);

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        title="Documents"
        className={dark ? "flex h-9 items-center gap-2 rounded-lg border border-white/10 px-2.5 text-sm text-slate-300 hover:bg-white/10 hover:text-white md:h-10" : "flex h-9 items-center gap-2 rounded-lg border border-slate-200 px-2.5 text-sm text-slate-700"}
      >
        <FileSearch className="size-4" /> <span className="hidden lg:inline">Documents</span>
      </button>
      {open && (
        <div className="fixed inset-x-0 bottom-0 z-[55] flex h-[50dvh] flex-col border-t border-slate-200 bg-white text-slate-900 shadow-2xl md:inset-y-0 md:right-0 md:left-auto md:h-dvh md:w-[440px] md:border-t-0 md:border-l">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <p className="font-semibold">Find a paper</p>
            <button onClick={() => setOpen(false)} className="rounded p-1 text-slate-500 hover:bg-slate-100" aria-label="Close"><X className="size-4" /></button>
          </div>
          <div className="p-3"><SearchInput autoFocus placeholder="Load #, rate con #, unit, permit, policy…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <ul className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto">
            {rows === null && <li className="flex items-center gap-2 px-4 py-4 text-sm text-slate-500"><Loader2 className="size-4 animate-spin" /> Searching…</li>}
            {rows?.length === 0 && <li className="px-4 py-4 text-sm text-slate-400">Nothing found.</li>}
            {rows?.map((r) => (
              <li key={r.id}>
                <button
                  disabled={!r.fileName}
                  onClick={() => { viewer.open({ id: r.id, name: r.name, mimeType: r.mimeType }); setOpen(false); }}
                  className="block w-full px-4 py-2.5 text-left text-sm hover:bg-slate-50 disabled:opacity-50"
                >
                  <p className="font-medium">{r.name}</p>
                  <p className="text-xs text-slate-500">{r.category} · {ENTITY_LABEL[r.entityType] ?? r.entityType}{r.docNumber ? ` · #${r.docNumber}` : ""}{r.expiresAt ? ` · exp ${fmtDay(r.expiresAt)}` : ""}{!r.fileName ? " · no file" : ""}</p>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
