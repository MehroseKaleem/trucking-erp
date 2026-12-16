"use client";

import { useState, useTransition } from "react";
import { Copy, Loader2, Plus, UserPlus } from "lucide-react";
import { toast } from "sonner";
import type { ApplicationLink, DriverApplication } from "@prisma/client";
import { PageHeader, TableCard, Td, Th } from "@/components/common/page-header";
import { Field, TextInput } from "@/components/common/form";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import { useDocViewer } from "@/components/common/doc-viewer";
import { createApplicationLink, onboardFromApplication, saveHiringForm, setApplicationStatus } from "@/app/actions/hiring";
import { fmtDateTime } from "@/lib/dates";
import { PdfPlacer } from "./pdf-placer";

type FormField = { key: string; label: string; page: number; x: number; y: number; size: number; type: "text" | "date" | "signature" };
type HForm = { id: string; name: string; fields: FormField[]; fileName: string; active: boolean };

export function HiringView({ origin, apps, links, forms, docs, subs }: { origin: string; apps: DriverApplication[]; links: ApplicationLink[]; forms: HForm[]; docs: { id: string; name: string; entityId: string | null; mimeType: string | null }[]; subs: { applicationId: string; formId: string; signatureName: string | null; signedAt: Date | null }[] }) {
  const [note, setNote] = useState("");
  const [open, setOpen] = useState<DriverApplication | null>(null);
  const [editForm, setEditForm] = useState<HForm | "new" | null>(null);
  const [pending, start] = useTransition();
  const viewer = useDocViewer();
  const run = (p: Promise<{ ok: boolean; message?: string; error?: string }>) => start(async () => { const r = await p; if (r.ok) toast.success(r.message); else toast.error(r.error); });
  const copy = (t: string) => { navigator.clipboard?.writeText(`${origin}/apply/${t}`); toast.success("Link copied."); };

  return (
    <>
      <PageHeader title="Hiring" meta={["Online driver application", "Hiring package signed online", "Onboard a driver from an application"]} />
      <div className="mb-6 grid gap-6 xl:grid-cols-2">
        <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-bold">Application links</h2>
          <p className="mb-3 text-sm text-slate-500">Send a link to an applicant. No sign-in needed. Links last 60 days.</p>
          <div className="flex gap-2"><TextInput placeholder="Note (e.g. applicant name)" value={note} onChange={(e) => setNote(e.target.value)} /><Button disabled={pending} onClick={() => start(async () => { const r = await createApplicationLink(note); if (r.ok) { copy(r.data!.token); setNote(""); } else toast.error(r.error); })} className="gap-1.5"><Plus className="size-4" /> Make link</Button></div>
          <ul className="mt-3 divide-y divide-slate-100 text-sm">{links.map((l) => <li key={l.id} className="flex items-center justify-between gap-2 py-2"><span className="min-w-0 flex-1 truncate font-mono text-xs">{origin}/apply/{l.token}</span><span className="text-xs text-slate-500">{l.note}</span><button onClick={() => copy(l.token)} className="rounded p-1 text-slate-500 hover:bg-slate-100" aria-label="Copy link"><Copy className="size-3.5" /></button></li>)}</ul>
        </section>
        <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between"><h2 className="font-bold">Hiring package (forms to sign online)</h2><Button size="sm" variant="outline" onClick={() => setEditForm("new")} className="gap-1"><Plus className="size-3.5" /> Upload form</Button></div>
          <ul className="mt-3 divide-y divide-slate-100 text-sm">{forms.length === 0 && <li className="py-3 text-slate-400">No forms yet.</li>}{forms.map((f) => <li key={f.id} className="flex items-center justify-between py-2"><span>{f.name} <span className="text-xs text-slate-500">({f.fields.length} fields)</span></span><button onClick={() => setEditForm(f)} className="text-xs font-semibold hover:underline">Edit fields</button></li>)}</ul>
        </section>
      </div>
      <TableCard>
        <table className="w-full min-w-[800px]">
          <thead><tr><Th>Applicant</Th><Th>Contact</Th><Th>Received</Th><Th>Papers</Th><Th>Status</Th><Th /></tr></thead>
          <tbody>
            {apps.length === 0 && <tr><td colSpan={6} className="py-10 text-center text-sm text-slate-400">No applications yet.</td></tr>}
            {apps.map((a) => (
              <tr key={a.id}>
                <Td><button className="font-semibold hover:underline" onClick={() => setOpen(a)}>{a.name}</button></Td>
                <Td className="text-sm">{[a.phone, a.email].filter(Boolean).join(" · ")}</Td>
                <Td className="text-sm">{fmtDateTime(a.createdAt)}</Td>
                <Td className="text-sm">{docs.filter((d) => d.entityId === a.id).length} uploads · {subs.filter((s) => s.applicationId === a.id).length}/{forms.length} signed</Td>
                <Td className="text-sm font-semibold">{a.status === "HIRED" ? "Hired" : a.status === "DECLINED" ? "Declined" : a.status === "REVIEWED" ? "Reviewed" : "New"}</Td>
                <Td className="text-right">{a.status !== "HIRED" && <Button size="sm" disabled={pending} onClick={() => run(onboardFromApplication(a.id))} className="gap-1"><UserPlus className="size-3.5" /> Onboard</Button>}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>
      {open && (
        <Modal open onOpenChange={(o) => !o && setOpen(null)} title={`Application — ${open.name}`} size="lg"
          footer={<><Button variant="outline" onClick={() => run(setApplicationStatus(open.id, "DECLINED"))}>Decline</Button><Button variant="outline" onClick={() => run(setApplicationStatus(open.id, "REVIEWED"))}>Mark reviewed</Button>{open.status !== "HIRED" && <Button onClick={() => run(onboardFromApplication(open.id))}>Onboard as driver</Button>}</>}>
          <dl className="grid gap-2 text-sm sm:grid-cols-2">{Object.entries(open.data as Record<string, string>).map(([k, v]) => <div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd className="whitespace-pre-wrap">{String(v)}</dd></div>)}</dl>
          <ul className="mt-4 space-y-1 text-sm">{docs.filter((d) => d.entityId === open.id).map((d) => <li key={d.id}><button className="underline" onClick={() => viewer.open({ id: d.id, name: d.name, mimeType: d.mimeType })}>{d.name}</button></li>)}</ul>
          <ul className="mt-2 space-y-1 text-sm">{subs.filter((s) => s.applicationId === open.id).map((s) => <li key={s.formId}>✓ {forms.find((f) => f.id === s.formId)?.name} signed by {s.signatureName} {s.signedAt ? fmtDateTime(s.signedAt) : ""}</li>)}</ul>
        </Modal>
      )}
      {editForm && <FormEditor form={editForm === "new" ? null : editForm} onClose={() => setEditForm(null)} />}
    </>
  );
}

function FormEditor({ form, onClose }: { form: HForm | null; onClose: () => void }) {
  const [name, setName] = useState(form?.name ?? "");
  const [fields, setFields] = useState<FormField[]>(form?.fields ?? []);
  const [file, setFile] = useState<File | null>(null);
  const [pending, start] = useTransition();
  const [sel, setSel] = useState(0);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const set = (i: number, patch: Partial<FormField>) => setFields((f) => f.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const source = file ?? (form ? `/api/hiring-forms/${form.id}` : null);
  const save = () => start(async () => { const fd = new FormData(); fd.set("name", name); fd.set("fields", JSON.stringify(fields)); if (file) fd.set("file", file); const r = await saveHiringForm(form?.id ?? null, fd); if (r.ok) { toast.success(r.message); onClose(); } else toast.error(r.error); });
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={form ? `Hiring form — ${form.name}` : "Upload a hiring form"} description="Add a field, then click on the page where it goes. (Or type the page and position in points from the bottom-left.)" size="xl"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={pending} onClick={save}>{pending && <Loader2 className="animate-spin" />} Save</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Form name"><TextInput value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={form ? `Replace PDF (now ${form.fileName})` : "PDF form"}><input type="file" accept="application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-sm" /></Field>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
        <span>Click a row below to select a field, then click on the page where it goes.</span>
        <span className="ml-auto">Page <button className="rounded border px-2" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>‹</button> {page} / {pages} <button className="rounded border px-2" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>›</button></span>
      </div>
      <div className="mt-2">
        <PdfPlacer source={source} page={page} onPageCount={setPages} marks={fields.map((f, i) => ({ label: f.label, page: f.page, x: f.x, y: f.y, selected: i === sel }))} onPlace={(x, y) => fields[sel] && set(sel, { page, x, y })} />
      </div>
      <table className="mt-4 w-full text-sm">
        <thead><tr className="text-left text-xs text-slate-500 uppercase"><th>Label</th><th>Type</th><th>Page</th><th>X</th><th>Y</th><th>Size</th><th /></tr></thead>
        <tbody>
          {fields.map((f, i) => (
            <tr key={i} onClick={() => { setSel(i); setPage(f.page); }} className={i === sel ? "bg-blue-50" : ""}>
              <td><input className="w-full rounded border px-2 py-1" value={f.label} onChange={(e) => set(i, { label: e.target.value, key: e.target.value.toLowerCase().replace(/\W+/g, "_") })} /></td>
              <td><select className="rounded border px-1 py-1" value={f.type} onChange={(e) => set(i, { type: e.target.value as FormField["type"] })}><option value="text">Text</option><option value="date">Date</option><option value="signature">Signature</option></select></td>
              {(["page", "x", "y", "size"] as const).map((k) => <td key={k}><input type="number" className="w-20 rounded border px-2 py-1" value={f[k]} onChange={(e) => set(i, { [k]: Number(e.target.value) })} /></td>)}
              <td><button onClick={() => setFields((x) => x.filter((_, j) => j !== i))} className="text-xs text-red-600">Remove</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      <button onClick={() => { setFields((f) => [...f, { key: `field_${f.length + 1}`, label: "Full name", page, x: 100, y: 600, size: 10, type: "text" }]); setSel(fields.length); }} className="mt-2 text-sm font-semibold">+ Add field</button>
    </Modal>
  );
}
