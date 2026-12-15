"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { Check, Columns2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { CheckResolution } from "@prisma/client";
import { PageHeader, StatCard } from "@/components/common/page-header";
import { Field, TextArea } from "@/components/common/form";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import { resolveCheck } from "@/app/actions/checks";
import { fmtDateTime } from "@/lib/dates";
import type { CheckItem } from "@/lib/checks";
import { cn } from "@/lib/utils";

const GROUPS = ["Rate con vs load", "Invoice vs payment", "Factoring", "Fuel", "Settlement vs loads", "Paid without a statement", "Possible duplicates"] as const;

export function ChecksView({ items, resolved, papers }: { items: CheckItem[]; resolved: CheckResolution[]; papers: { id: string; name: string; category: string; entityType: string; entityId: string | null }[] }) {
  const [group, setGroup] = useState<string>("");
  const [accepting, setAccepting] = useState<CheckItem | null>(null);
  const [pending, start] = useTransition();
  const shown = useMemo(() => items.filter((i) => !group || i.group === group), [items, group]);
  const reviewable = items.filter((i) => i.review);
  const reviewHref = (i: CheckItem) => `/checks/review?type=${i.review!.recordType}&id=${i.review!.recordId}${i.review!.documentId ? `&doc=${i.review!.documentId}` : ""}&n=${reviewable.indexOf(i)}`;
  const paperHref = (p: (typeof papers)[number]) => (p.category === "Fuel Statement" ? `/checks/review?type=FuelStatement&id=${p.id}&doc=${p.id}` : p.entityType === "Load" ? `/checks/review?type=Load&id=${p.entityId}&doc=${p.id}` : p.entityType === "PayStatement" ? `/checks/review?type=PayStatement&id=${p.entityId}&doc=${p.id}` : `/documents?open=${p.id}`);

  return (
    <>
      <PageHeader title="Needs Checking" meta={["The app compares numbers on different papers and lists any difference", "Nothing changes by itself — Fix or Accept with a note"]} />
      <div className="mb-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Differences to look at" value={items.length} valueClass={items.length ? "text-orange-600" : "text-emerald-600"} />
        <StatCard label="Possible duplicates" value={items.filter((i) => i.group === "Possible duplicates").length} />
        <StatCard label="Can open side by side" value={reviewable.length} sub="Paper on one side, the record on the other" />
        <StatCard label="Accepted / fixed (recent)" value={resolved.length} />
      </div>
      <div className="mb-4 flex h-11 w-fit max-w-full items-center overflow-x-auto rounded-lg border border-slate-200 bg-slate-100 p-1">
        <button onClick={() => setGroup("")} className={cn("h-full shrink-0 rounded-md px-3 text-sm", !group ? "bg-white font-medium shadow-sm" : "text-slate-600")}>All ({items.length})</button>
        {GROUPS.map((g) => <button key={g} onClick={() => setGroup(g)} className={cn("h-full shrink-0 rounded-md px-3 text-sm whitespace-nowrap", group === g ? "bg-white font-medium shadow-sm" : "text-slate-600")}>{g} ({items.filter((i) => i.group === g).length})</button>)}
      </div>
      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
        {shown.length === 0 && <li className="p-10 text-center text-sm text-slate-400">Nothing to check — everything matches.</li>}
        {shown.map((i) => (
          <li key={i.key} className="flex flex-wrap items-center gap-3 p-4">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">{i.group}</p>
              <p className="font-semibold text-slate-900">{i.title}</p>
              <p className="text-sm text-slate-600">{i.detail}</p>
            </div>
            {i.review && <Link href={reviewHref(i)}><Button size="sm" variant="outline" className="gap-1.5"><Columns2 className="size-3.5" /> Check side by side</Button></Link>}
            <Link href={i.href}><Button size="sm" variant="outline">Fix</Button></Link>
            <Button size="sm" variant="outline" onClick={() => setAccepting(i)}>Accept with a note</Button>
            <Button size="sm" variant="ghost" disabled={pending} title="I fixed it" onClick={() => start(async () => { const r = await resolveCheck(i.key, "FIXED", ""); if (r.ok) toast.success(r.message); else toast.error(r.error); })}><Check className="size-4" /></Button>
          </li>
        ))}
      </ul>

      <section className="mt-8 grid gap-6 xl:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-bold">Check a paper against the system</h2>
          <p className="mb-3 text-sm text-slate-500">Rate cons, BOL / POD, broker payments, factoring and fuel card statements, other companies&apos; statements.</p>
          <ul className="divide-y divide-slate-100 text-sm">
            {papers.map((p) => <li key={p.id} className="flex items-center justify-between gap-3 py-2"><span><b>{p.name}</b> <span className="text-slate-500">· {p.category}</span></span><Link href={paperHref(p)} className="text-xs font-semibold text-slate-800 hover:underline">Open side by side →</Link></li>)}
            {papers.length === 0 && <li className="py-4 text-slate-400">No papers uploaded yet.</li>}
          </ul>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-3 font-bold">Recently accepted or fixed</h2>
          <ul className="divide-y divide-slate-100 text-sm">
            {resolved.map((r) => <li key={r.id} className="py-2"><b>{r.status === "ACCEPTED" ? "Accepted" : "Fixed"}</b> by {r.userName} · {fmtDateTime(r.createdAt)}{r.note ? ` — ${r.note}` : ""}</li>)}
          </ul>
        </div>
      </section>
      {accepting && <AcceptDialog item={accepting} onClose={() => setAccepting(null)} />}
    </>
  );
}

function AcceptDialog({ item, onClose }: { item: CheckItem; onClose: () => void }) {
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="Accept with a note" description={item.title} size="md"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={pending || note.trim().length < 3} onClick={() => start(async () => { const r = await resolveCheck(item.key, "ACCEPTED", note); if (r.ok) { toast.success(r.message); onClose(); } else toast.error(r.error); })}>{pending && <Loader2 className="animate-spin" />} Accept</Button></>}>
      <Field label="Why is this OK?" hint="Kept with your name and the date."><TextArea value={note} onChange={(e) => setNote(e.target.value)} /></Field>
    </Modal>
  );
}
