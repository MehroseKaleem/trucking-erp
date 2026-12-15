"use client";

import { CardTable } from "@/components/common/table-card";
import { useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { ExternalLink, FileText, Loader2, Paperclip, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { Document } from "@prisma/client";
import { PageHeader, StatCard, TableCard, Td, Th } from "@/components/common/page-header";
import { Field, NativeSelect, TextInput } from "@/components/common/form";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import { ExpiryText } from "@/components/common/status";
import { deleteDocument, saveDocument } from "@/app/actions/documents";
import { DOC_CATEGORIES, DOC_ENTITY_TYPES, DOC_MAX_BYTES } from "@/lib/catalog";
import { complianceLabel, complianceTone } from "@/lib/compliance-format";
import { daysUntil, fmtDay, toDateInput } from "@/lib/dates";
import { cn } from "@/lib/utils";
import type { ComplianceItem } from "@/lib/compliance";

type Doc = Omit<Document, "fileData"> & { ownerLabel: string };
type Entities = { drivers: { id: string; name: string }[]; trucks: { id: string; unitNumber: string }[]; trailers: { id: string; unitNumber: string }[] };

const AREAS = ["All", "Company", "Driver", "Truck", "Trailer"] as const;
const kb = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export function DocumentsView({
  company, documents, compliance, entities, canEdit,
}: { company: { name: string; dotNumber: string; mcNumber: string | null } | null; documents: Doc[]; compliance: ComplianceItem[]; entities: Entities; canEdit: boolean }) {
  const [area, setArea] = useState<(typeof AREAS)[number]>("All");
  const [attentionOnly, setAttentionOnly] = useState(true);
  const [form, setForm] = useState<{ key: number; doc: Doc | null } | null>(null);
  const [pending, start] = useTransition();

  const overdue = compliance.filter((c) => c.days === null || c.days < 0);
  const soon = compliance.filter((c) => c.days !== null && c.days >= 0 && c.days <= 30);

  const watch = useMemo(
    () => compliance.filter((c) => (area === "All" || c.area === area) && (!attentionOnly || c.days === null || c.days <= 60)),
    [compliance, area, attentionOnly],
  );

  const remove = (d: Doc) => {
    if (!window.confirm(`Delete "${d.name}"${d.fileName ? " and its file" : ""}?`)) return;
    start(async () => {
      const r = await deleteDocument(d.id);
      if (r.ok) toast.success(r.message);
      else toast.error(r.error);
    });
  };

  const safer = company ? `https://safer.fmcsa.dot.gov/query.asp?searchtype=ANY&query_type=queryCarrierSnapshot&query_param=USDOT&query_string=${company.dotNumber}` : null;

  return (
    <>
      <PageHeader
        title="Documents & FMCSA Compliance"
        meta={[company ? `USDOT #${company.dotNumber}${company.mcNumber ? ` · MC #${company.mcNumber}` : ""}` : "Company", "Authority, Insurance & Qualification Files"]}
        actions={
          <>
            {safer && (
              <a href={safer} target="_blank" rel="noopener noreferrer" className="flex h-11 items-center gap-2 rounded-lg border border-slate-200 bg-white px-5 text-[15px] font-medium hover:bg-slate-50">
                FMCSA SAFER Snapshot <ExternalLink className="size-4" />
              </a>
            )}
            {canEdit && (
              <Button className="h-11 gap-2 px-5 text-[15px]" onClick={() => setForm({ key: Date.now(), doc: null })}>
                <Plus className="size-4" /> + Add Document
              </Button>
            )}
          </>
        }
      />

      <div className="mb-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Expired / Action Needed" value={overdue.length} valueClass={overdue.length ? "text-red-600" : "text-emerald-600"} sub={overdue.length ? "Fix before dispatching" : "Nothing expired"} />
        <StatCard label="Expiring Within 30 Days" value={soon.length} valueClass={soon.length ? "text-orange-600" : ""} sub="Renew now to avoid out-of-service" />
        <StatCard label="Items Tracked" value={compliance.length} sub="CDL, medical, inspections, registrations, documents" />
        <StatCard label="Documents on File" value={documents.length} sub={`${documents.filter((d) => d.fileName).length} with an uploaded copy`} />
      </div>

      <section className="mb-6 rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-5">
          <div>
            <h2 className="font-bold text-slate-900">Compliance Watchlist</h2>
            <p className="text-sm text-slate-500">Everything with an expiration date, soonest first</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" className="size-4 accent-slate-900" checked={attentionOnly} onChange={(e) => setAttentionOnly(e.target.checked)} />
              Due within 60 days only
            </label>
            <div className="flex items-center rounded-lg border border-slate-200 bg-slate-100 p-1">
              {AREAS.map((a) => (
                <button key={a} onClick={() => setArea(a)} className={cn("rounded-md px-3 py-1 text-sm", area === a ? "bg-white font-medium text-slate-900 shadow-sm" : "text-slate-600")}>
                  {a}
                </button>
              ))}
            </div>
          </div>
        </div>
        <CardTable>
          <table className="w-full min-w-[720px]">
            <thead>
              <tr><Th>Area</Th><Th>Subject</Th><Th>Requirement</Th><Th>Expires</Th><Th>Status</Th></tr>
            </thead>
            <tbody>
              {watch.length === 0 && <tr><td colSpan={5} className="border-t border-slate-100 py-10 text-center text-sm text-slate-400">All clear — nothing due in the next 60 days.</td></tr>}
              {watch.map((c) => (
                <tr key={c.key} className="hover:bg-slate-50/60">
                  <Td className="text-slate-600">{c.area}</Td>
                  <Td><Link href={c.href} className="font-semibold text-slate-900 hover:underline">{c.subject}</Link></Td>
                  <Td className="text-slate-700">{c.item}</Td>
                  <Td className="font-mono text-slate-600">{c.dueDate ? fmtDay(c.dueDate) : "—"}</Td>
                  <Td><ExpiryText tone={complianceTone(c.days)}>{complianceLabel(c.days)}</ExpiryText></Td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardTable>
      </section>

      <h2 className="mb-3 text-sm font-bold tracking-wider text-slate-600 uppercase">Document Register</h2>
      <TableCard>
        <table className="w-full min-w-[980px]">
          <thead>
            <tr><Th>Document</Th><Th>Category</Th><Th>Belongs To</Th><Th>Expires</Th><Th>File</Th>{canEdit && <Th className="text-right">Actions</Th>}</tr>
          </thead>
          <tbody>
            {documents.length === 0 && <tr><td colSpan={6} className="border-t border-slate-100 py-12 text-center text-sm text-slate-400">No documents yet.</td></tr>}
            {documents.map((d) => {
              const days = d.expiresAt ? daysUntil(d.expiresAt) : null;
              return (
                <tr key={d.id} className="hover:bg-slate-50/60">
                  <Td>
                    <p className="font-semibold text-slate-900">{d.name}</p>
                    {d.notes && <p className="max-w-[320px] text-xs text-slate-500">{d.notes}</p>}
                  </Td>
                  <Td className="text-slate-700">{d.category}</Td>
                  <Td className="text-slate-700">{d.ownerLabel}</Td>
                  <Td>
                    {d.expiresAt ? (
                      <>
                        <p className="font-mono text-sm">{fmtDay(d.expiresAt)}</p>
                        <ExpiryText tone={complianceTone(days)}>{complianceLabel(days)}</ExpiryText>
                      </>
                    ) : (
                      <span className="text-sm text-slate-400">No expiry</span>
                    )}
                  </Td>
                  <Td>
                    {d.fileName ? (
                      <a href={`/api/documents/${d.id}`} target="_blank" className="inline-flex items-center gap-1.5 text-sm text-blue-700 hover:underline">
                        <Paperclip className="size-4" /> {d.fileName} <span className="text-xs text-slate-400">({kb(d.fileSize ?? 0)})</span>
                      </a>
                    ) : (
                      <span className="text-sm text-slate-400">Not uploaded</span>
                    )}
                  </Td>
                  {canEdit && (
                    <Td className="text-right whitespace-nowrap">
                      <button onClick={() => setForm({ key: Date.now(), doc: d })} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Edit document"><Pencil className="size-4" /></button>
                      <button disabled={pending} onClick={() => remove(d)} className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="Delete document"><Trash2 className="size-4" /></button>
                    </Td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableCard>
      <p className="mt-3 text-xs text-slate-500">
        Driver CDL/medical dates are edited on Drivers; truck and trailer inspection and registration dates on Trucks/Trailers.
      </p>

      {form && <DocumentForm key={form.key} doc={form.doc} entities={entities} onClose={() => setForm(null)} />}
    </>
  );
}

function DocumentForm({ doc, entities, onClose }: { doc: Doc | null; entities: Entities; onClose: () => void }) {
  const [entityType, setEntityType] = useState(doc?.entityType ?? "Company");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);

  const submit = () =>
    start(async () => {
      const fd = new FormData(formRef.current!);
      const file = fd.get("file");
      if (file instanceof File && file.size > DOC_MAX_BYTES) {
        setErrors({ file: "Files must be 4 MB or smaller." });
        return;
      }
      const r = await saveDocument(doc?.id ?? null, fd);
      if (r.ok) {
        toast.success(r.message);
        onClose();
      } else {
        setErrors(r.fieldErrors ?? {});
        toast.error(r.error);
      }
    });

  const options =
    entityType === "Driver" ? entities.drivers.map((d) => ({ id: d.id, label: d.name }))
      : entityType === "Truck" ? entities.trucks.map((t) => ({ id: t.id, label: `Unit ${t.unitNumber}` }))
        : entityType === "Trailer" ? entities.trailers.map((t) => ({ id: t.id, label: t.unitNumber }))
          : [];

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={doc ? `Edit — ${doc.name}` : "Add Compliance Document"}
      description="Track expiration dates and keep a copy on file (PDF, PNG, JPEG or WebP, up to 4 MB)"
      size="md"
      footer={
        <>
          <Button variant="outline" className="h-10 px-5" onClick={onClose}>Cancel</Button>
          <Button className="h-10 px-5" disabled={pending} onClick={submit}>{pending && <Loader2 className="animate-spin" />} Save Document</Button>
        </>
      }
    >
      <form ref={formRef} onSubmit={(e) => { e.preventDefault(); submit(); }} className="space-y-4">
        <Field label="Document Name" required error={errors.name}>
          <TextInput name="name" defaultValue={doc?.name} placeholder="Certificate of Insurance — Progressive" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category" required error={errors.category}>
            <NativeSelect name="category" defaultValue={doc?.category ?? "Insurance"}>
              {DOC_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Expiration Date" error={errors.expiresAt} hint="Leave blank if it doesn't expire">
            <TextInput type="date" name="expiresAt" defaultValue={toDateInput(doc?.expiresAt)} />
          </Field>
          <Field label="Belongs To">
            <NativeSelect name="entityType" value={entityType} onChange={(e) => setEntityType(e.target.value)}>
              {DOC_ENTITY_TYPES.map((t) => <option key={t}>{t}</option>)}
            </NativeSelect>
          </Field>
          {entityType !== "Company" && (
            <Field label={entityType} required error={errors.entityId}>
              <NativeSelect name="entityId" defaultValue={doc?.entityType === entityType ? doc.entityId ?? "" : ""}>
                <option value="">Select…</option>
                {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </NativeSelect>
            </Field>
          )}
        </div>
        <Field label="Notes" error={errors.notes}><TextInput name="notes" defaultValue={doc?.notes ?? ""} placeholder="Policy #, agent, renewal contact…" /></Field>
        <Field label={doc?.fileName ? "Replace File" : "Upload File"} error={errors.file} hint={doc?.fileName ? `Current: ${doc.fileName}` : "Optional"}>
          <input
            type="file"
            name="file"
            accept="application/pdf,image/png,image/jpeg,image/webp"
            className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-slate-900 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-white hover:file:bg-slate-700"
          />
        </Field>
        <p className="flex items-center gap-2 text-xs text-slate-500"><FileText className="size-4" /> Files are stored privately and only visible to signed-in staff with document access.</p>
      </form>
    </Modal>
  );
}
