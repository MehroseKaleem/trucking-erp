"use client";

import { useState, useTransition } from "react";
import { FileUp, Loader2, Pencil, Plus, Printer } from "lucide-react";
import { toast } from "sonner";
import type { Letter, LetterTemplate } from "@prisma/client";
import { PageHeader, TableCard, Td, Th } from "@/components/common/page-header";
import { Field, NativeSelect, TextArea, TextInput } from "@/components/common/form";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import { PapersPanel } from "@/components/common/papers-panel";
import { fillLetter, saveLetter, saveTemplate, templateFromUpload } from "@/app/actions/letters";
import { fmtDateTime, todayInCompanyTz } from "@/lib/dates";

type People = { drivers: { id: string; name: string }[]; dispatchers: { id: string; name: string }[]; team: { id: string; name: string }[] };

export function LettersView({ templates, letters, people }: { templates: LetterTemplate[]; letters: Letter[]; people: People }) {
  const [writing, setWriting] = useState<Letter | "new" | null>(null);
  const [tpl, setTpl] = useState<LetterTemplate | "new" | null>(null);
  return (
    <>
      <PageHeader title="Letters" meta={["On company letterhead", "Fields fill in from the person's record", "Print, save as PDF, keep a copy on file"]}
        actions={<><Button variant="outline" className="h-11 gap-2" onClick={() => setTpl("new")}><Plus className="size-4" /> New template</Button><Button className="h-11 gap-2" onClick={() => setWriting("new")}><Plus className="size-4" /> Write a letter</Button></>} />
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <TableCard>
          <table className="w-full min-w-[600px]">
            <thead><tr><Th>Letter</Th><Th>To</Th><Th>Saved</Th><Th /></tr></thead>
            <tbody>
              {letters.length === 0 && <tr><td colSpan={4} className="py-10 text-center text-sm text-slate-400">No letters yet.</td></tr>}
              {letters.map((l) => (
                <tr key={l.id}>
                  <Td className="font-semibold">{l.title}</Td><Td>{l.personName ?? "—"}</Td><Td className="text-sm">{fmtDateTime(l.updatedAt)}</Td>
                  <Td className="text-right whitespace-nowrap">
                    <a href={`/print/letter/${l.id}`} target="_blank" rel="noreferrer" className="inline-flex rounded p-1.5 text-slate-400 hover:bg-slate-100" title="Print / PDF"><Printer className="size-4" /></a>
                    <button onClick={() => setWriting(l)} className="rounded p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Edit"><Pencil className="size-4" /></button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableCard>
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-2 font-bold">Templates</h2>
          <p className="mb-3 text-xs text-slate-500">Fields: [Full name], [First name], [Address], [Position], [Start date], [End date], [Effective date], [Today], [Company name], [Company address], [Company phone]</p>
          <ul className="divide-y divide-slate-100 text-sm">{templates.map((t) => <li key={t.id} className="flex items-center justify-between py-2"><span>{t.name}</span><button onClick={() => setTpl(t)} className="text-xs font-semibold hover:underline">Edit</button></li>)}</ul>
        </section>
      </div>
      {writing && <LetterEditor letter={writing === "new" ? null : writing} templates={templates} people={people} onClose={() => setWriting(null)} />}
      {tpl && <TemplateEditor tpl={tpl === "new" ? null : tpl} onClose={() => setTpl(null)} />}
    </>
  );
}

function LetterEditor({ letter, templates, people, onClose }: { letter: Letter | null; templates: LetterTemplate[]; people: People; onClose: () => void }) {
  const [templateId, setTemplateId] = useState(letter?.templateId ?? templates[0]?.id ?? "");
  const [person, setPerson] = useState(letter?.personType && letter.personId ? `${letter.personType}:${letter.personId}` : people.drivers[0] ? `DRIVER:${people.drivers[0].id}` : "");
  const [effective, setEffective] = useState(todayInCompanyTz());
  const [title, setTitle] = useState(letter?.title ?? templates[0]?.name ?? "");
  const [body, setBody] = useState(letter?.body ?? "");
  const [personName, setPersonName] = useState(letter?.personName ?? "");
  const [id, setId] = useState<string | null>(letter?.id ?? null);
  const [pending, start] = useTransition();
  const [pt, pid] = person.split(":") as ["DRIVER" | "DISPATCHER" | "TEAM", string];
  const fill = () => start(async () => { const r = await fillLetter(templateId, { type: pt, id: pid }, effective); if (r.ok && r.data) { setBody(r.data.body); setPersonName(r.data.name); setTitle(`${templates.find((t) => t.id === templateId)?.name ?? "Letter"} — ${r.data.name}`); } else if (!r.ok) toast.error(r.error); });
  const save = () => start(async () => { const r = await saveLetter(id, { templateId, personType: pt, personId: pid, personName, title, body }); if (r.ok) { toast.success(r.message); setId(r.data!.id); } else toast.error(r.error); });
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={id ? "Letter" : "Write a letter"} size="xl"
      footer={<><Button variant="outline" onClick={onClose}>Close</Button>{id && <a href={`/print/letter/${id}`} target="_blank" rel="noreferrer"><Button variant="outline" className="gap-2"><Printer className="size-4" /> Print / PDF</Button></a>}<Button disabled={pending} onClick={save}>{pending && <Loader2 className="animate-spin" />} Save (copy on file)</Button></>}>
      <div className="grid gap-4 sm:grid-cols-4">
        <Field label="Template"><NativeSelect value={templateId} onChange={(e) => setTemplateId(e.target.value)}>{templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</NativeSelect></Field>
        <Field label="To">
          <NativeSelect value={person} onChange={(e) => setPerson(e.target.value)}>
            <optgroup label="Drivers">{people.drivers.map((p) => <option key={p.id} value={`DRIVER:${p.id}`}>{p.name}</option>)}</optgroup>
            <optgroup label="Dispatchers">{people.dispatchers.map((p) => <option key={p.id} value={`DISPATCHER:${p.id}`}>{p.name}</option>)}</optgroup>
            <optgroup label="Team">{people.team.map((p) => <option key={p.id} value={`TEAM:${p.id}`}>{p.name}</option>)}</optgroup>
          </NativeSelect>
        </Field>
        <Field label="Effective date"><TextInput type="date" value={effective} onChange={(e) => setEffective(e.target.value)} /></Field>
        <div className="flex items-end"><Button variant="outline" disabled={pending} onClick={fill} className="w-full">Fill in from the record</Button></div>
        <Field label="Title" className="sm:col-span-4"><TextInput value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <Field label="Letter (edit freely after filling)" className="sm:col-span-4"><TextArea className="min-h-80 font-serif" value={body} onChange={(e) => setBody(e.target.value)} /></Field>
      </div>
      {pt && pid && (
        <div className="mt-4">
          <PapersPanel entityType={pt === "DRIVER" ? "Driver" : pt === "DISPATCHER" ? "Dispatcher" : "TeamMember"} entityId={pid} title="Upload a signed copy or a letter made elsewhere (kept on this person's record)" defaultCategory="Letter" />
        </div>
      )}
    </Modal>
  );
}

function TemplateEditor({ tpl, onClose }: { tpl: LetterTemplate | null; onClose: () => void }) {
  const [name, setName] = useState(tpl?.name ?? "");
  const [body, setBody] = useState(tpl?.body ?? "");
  const [pending, start] = useTransition();
  const fromFile = (f: File) => start(async () => { const fd = new FormData(); fd.set("file", f); const r = await templateFromUpload(fd); if (r.ok && r.data) { setBody(r.data.body); toast.success("Text read. Replace names and dates with [Full name], [Effective date] …"); } else if (!r.ok) toast.error(r.error); });
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={tpl ? `Template — ${tpl.name}` : "New template"} size="xl"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={pending} onClick={() => start(async () => { const r = await saveTemplate(tpl?.id ?? null, { name, body }); if (r.ok) { toast.success(r.message); onClose(); } else toast.error(r.error); })}>{pending && <Loader2 className="animate-spin" />} Save template</Button></>}>
      <div className="space-y-4">
        <Field label="Name"><TextInput value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <label className="flex items-center gap-2 text-sm"><FileUp className="size-4" /> Make it from an uploaded letter (PDF): <input type="file" accept="application/pdf" onChange={(e) => e.target.files?.[0] && fromFile(e.target.files[0])} /></label>
        <Field label="Letter text"><TextArea className="min-h-80 font-serif" value={body} onChange={(e) => setBody(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
