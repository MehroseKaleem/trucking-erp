"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { Eye, FileUp, Loader2, Paperclip, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { listPapers, type PaperRow } from "@/app/actions/papers";
import { deleteDocument, saveDocument } from "@/app/actions/documents";
import { useDocViewer } from "./doc-viewer";
import { useOptions } from "./lists-context";
import { askDuplicate } from "./duplicate-host";
import { Field, NativeSelect, TextInput } from "./form";
import { ExpiryText } from "./status";
import { Button } from "@/components/ui/button";
import { expiryStatus, fmtDay } from "@/lib/dates";

/**
 * Papers on one record: list, upload (with category, number and expiration date), open beside the page.
 * Uploading a newer paper with a new date closes its expiration task.
 */
export function PapersPanel({
  entityType, entityId, title = "Papers", suggest = [], defaultCategory, compact, onChange,
}: {
  entityType: string; entityId: string | null; title?: string; suggest?: string[]; defaultCategory?: string; compact?: boolean; onChange?: () => void;
}) {
  const [data, setData] = useState<{ rows: PaperRow[]; canUpload: boolean } | null>(null);
  const [adding, setAdding] = useState(false);
  const viewer = useDocViewer();
  const reload = useCallback(() => {
    if (entityType !== "Company" && !entityId) return setData({ rows: [], canUpload: false });
    listPapers(entityType, entityId).then(setData).catch(() => setData({ rows: [], canUpload: false }));
  }, [entityType, entityId]);
  useEffect(reload, [reload]);
  const [pending, start] = useTransition();

  const remove = (r: PaperRow) => {
    if (!confirm(`Delete “${r.name}”? This can't be undone.`)) return;
    start(async () => {
      const res = await deleteDocument(r.id);
      if (res.ok) { toast.success(res.message); reload(); onChange?.(); } else toast.error(res.error);
    });
  };

  const missing = suggest.filter((c) => !data?.rows.some((r) => r.category === c && r.fileName));

  return (
    <section className={compact ? "" : "rounded-xl border border-slate-200 p-4"}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-xs font-bold tracking-wider text-slate-600 uppercase"><Paperclip className="size-3.5" /> {title}</p>
        {data?.canUpload && !adding && (entityType === "Company" || entityId) && (
          <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setAdding(true)}><FileUp className="size-3.5" /> Upload paper</Button>
        )}
      </div>
      {!entityId && entityType !== "Company" && <p className="text-sm text-slate-500">Save the record first, then upload its papers.</p>}
      {data === null && entityId && <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="size-4 animate-spin" /> Loading…</p>}
      {missing.length > 0 && data && (
        <p className="mb-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">Missing: {missing.join(", ")}</p>
      )}
      {data && data.rows.length === 0 && entityId && <p className="text-sm text-slate-400">No papers yet.</p>}
      {data && data.rows.length > 0 && (
        <ul className="divide-y divide-slate-100 text-sm">
          {data.rows.map((r) => {
            const ex = r.expiresAt ? expiryStatus(r.expiresAt) : null;
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-slate-900">{r.name}{r.entityType !== entityType && <span className="ml-2 text-xs font-normal text-slate-500">(from insurance policy)</span>}</p>
                  <p className="text-xs text-slate-500">
                    {r.category}{r.docNumber ? ` · #${r.docNumber}` : ""}{r.expiresAt ? ` · expires ${fmtDay(r.expiresAt)} ` : ""}
                    {ex && <ExpiryText tone={ex.tone}>{ex.label}</ExpiryText>}
                    {!r.fileName && <span className="text-orange-600"> · no file</span>}
                  </p>
                </div>
                {r.fileName && (
                  <button className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100" onClick={() => viewer.open({ id: r.id, name: r.name, mimeType: r.mimeType })}>
                    <Eye className="size-3.5" /> View
                  </button>
                )}
                {r.canEdit && (
                  <button disabled={pending} className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" onClick={() => remove(r)} aria-label={`Delete ${r.name}`}>
                    <Trash2 className="size-3.5" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {adding && entityId !== undefined && (
        <UploadForm
          entityType={entityType}
          entityId={entityId}
          defaultCategory={defaultCategory ?? missing[0] ?? suggest[0]}
          onDone={(ok) => { setAdding(false); if (ok) { reload(); onChange?.(); } }}
        />
      )}
    </section>
  );
}

export function UploadForm({ entityType, entityId, defaultCategory, onDone }: { entityType: string; entityId: string | null; defaultCategory?: string; onDone: (ok: boolean) => void }) {
  const cats = useOptions("DOC_CATEGORY");
  const [category, setCategory] = useState(defaultCategory ?? cats[0]?.code ?? "Other");
  const [name, setName] = useState(defaultCategory ?? "");
  const [expiresAt, setExpiresAt] = useState("");
  const [docNumber, setDocNumber] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();

  const send = () =>
    start(async () => {
      const make = (reason?: string) => {
        const fd = new FormData();
        fd.set("name", name || category);
        fd.set("category", category);
        fd.set("entityType", entityType);
        if (entityId) fd.set("entityId", entityId);
        if (expiresAt) fd.set("expiresAt", expiresAt);
        if (docNumber) fd.set("docNumber", docNumber);
        if (file) fd.set("file", file);
        if (reason) fd.set("duplicateReason", reason);
        return saveDocument(null, fd);
      };
      let res = await make();
      if (!res.ok && res.duplicate) {
        const reason = await askDuplicate(res.duplicate);
        if (!reason) return;
        res = await make(reason);
      }
      if (res.ok) { toast.success(res.message); onDone(true); }
      else { setErrors(res.fieldErrors ?? {}); toast.error(res.error); }
    });

  return (
    <div className="mt-3 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Category" error={errors.category}>
          <NativeSelect value={category} onChange={(e) => { if (!name || name === category) setName(e.target.value); setCategory(e.target.value); }}>
            {cats.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Name" error={errors.name}><TextInput className="bg-white" value={name} onChange={(e) => setName(e.target.value)} placeholder="T-201 registration" /></Field>
        <Field label="Expiration date" hint="If the paper expires" error={errors.expiresAt}><TextInput className="bg-white" type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} /></Field>
        <Field label="Number (optional)" hint="Rate con #, policy #, permit #"><TextInput className="bg-white" value={docNumber} onChange={(e) => setDocNumber(e.target.value)} /></Field>
      </div>
      <Field label="File (PDF or photo, up to 4 MB)" error={errors.file}>
        <input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" capture="environment" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block w-full text-sm" />
      </Field>
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="outline" onClick={() => onDone(false)}>Cancel</Button>
        <Button size="sm" disabled={pending || !file} onClick={send}>{pending && <Loader2 className="animate-spin" />} Upload</Button>
      </div>
    </div>
  );
}
