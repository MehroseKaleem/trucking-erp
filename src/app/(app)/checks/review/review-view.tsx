"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { DocPanel } from "@/components/common/doc-viewer";
import { NativeSelect, TextInput } from "@/components/common/form";
import { Button } from "@/components/ui/button";
import { addFuelFromPaper, markPaperChecked, applyPaperValue } from "@/app/actions/checks";
import type { Review } from "@/lib/paper-review";
import { fmtDateTime } from "@/lib/dates";
import { cn } from "@/lib/utils";

type Decision = { decision: "MATCH" | "USED_PAPER" | "KEPT_SYSTEM"; note?: string };
const norm = (s: string) => s.replace(/[$,\s]/g, "").toLowerCase();

/**
 * Split screen: the paper on the left (top on a phone), the saved record on the right.
 * Matching fields are green; different ones are red with both values and two buttons.
 */
export function ReviewView({ review, trucks, prev, next, position }: { review: Review; trucks: { id: string; unitNumber: string }[]; prev: string | null; next: string | null; position: string | null }) {
  const router = useRouter();
  const [paper, setPaper] = useState<Record<string, string>>(Object.fromEntries(review.fields.map((f) => [f.field, f.paper])));
  const [decisions, setDecisions] = useState<Record<string, Decision>>(Object.fromEntries((review.checked?.fields ?? []).map((f) => [f.field, { decision: f.decision as Decision["decision"], note: f.note }])));
  const [truckFor, setTruckFor] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const doc = review.documents.find((d) => d.id === review.documentId) ?? review.documents[0] ?? null;

  const state = (f: Review["fields"][number]) => {
    const p = paper[f.field] ?? "";
    if (!p) return "empty";
    return norm(p) === norm(f.system) ? "match" : "differs";
  };
  const run = (p: Promise<{ ok: boolean; message?: string; error?: string }>, after?: () => void) => start(async () => { const r = await p; if (r.ok) { toast.success(r.message); after?.(); router.refresh(); } else toast.error(r.error); });
  const allExplained = review.fields.every((f) => state(f) !== "differs" || decisions[f.field]) && (review.lines ?? []).every((l) => l.status === "match" || decisions[`line:${l.key}`]);

  const finish = () =>
    run(markPaperChecked({
      recordType: review.recordType, recordId: review.recordId, documentId: review.documentId,
      fields: [
        ...review.fields.filter((f) => paper[f.field]).map((f) => ({ field: f.label, paper: paper[f.field], system: f.system, decision: decisions[f.field]?.decision ?? "MATCH", note: decisions[f.field]?.note })),
        ...(review.lines ?? []).filter((l) => l.status !== "match").map((l) => ({ field: l.paper ?? l.system ?? l.key, paper: l.paper ?? "", system: l.system ?? "", decision: decisions[`line:${l.key}`]?.decision ?? "KEPT_SYSTEM", note: decisions[`line:${l.key}`]?.note })),
      ],
    }), () => next && router.push(next));

  return (
    <div className="-mx-4 md:-mx-8 lg:-mx-12">
      <div className="mb-3 flex flex-wrap items-center gap-3 px-4 md:px-8 lg:px-12">
        <Link href="/checks" className="text-sm text-slate-600 hover:underline">← Needs checking</Link>
        <h1 className="min-w-0 flex-1 truncate text-lg font-bold text-slate-900">{review.title}</h1>
        {position && <span className="text-sm text-slate-500">{position}</span>}
        <Button size="sm" variant="outline" disabled={!prev} onClick={() => prev && router.push(prev)} className="gap-1"><ArrowLeft className="size-3.5" /> Previous</Button>
        <Button size="sm" variant="outline" disabled={!next} onClick={() => next && router.push(next)} className="gap-1">Next <ArrowRight className="size-3.5" /></Button>
      </div>
      <div className="grid gap-4 px-4 md:px-8 lg:grid-cols-2 lg:px-12">
        <div className="h-[50dvh] lg:sticky lg:top-20 lg:h-[calc(100dvh-7rem)]">
          {doc ? <DocPanel inline doc={doc} /> : <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-slate-300 text-sm text-slate-500">No paper uploaded for this record yet. <Link href={review.href} className="ml-1 underline">Upload it</Link>.</div>}
          {review.documents.length > 1 && (
            <NativeSelect className="mt-2" value={doc?.id ?? ""} onChange={(e) => router.replace(`/checks/review?type=${review.recordType}&id=${review.recordId}&doc=${e.target.value}`)}>
              {review.documents.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </NativeSelect>
          )}
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white">
            <div className="grid grid-cols-[1fr_1fr_1fr] gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs font-bold text-slate-500 uppercase"><span>Field</span><span>Paper</span><span>System</span></div>
            {review.fields.map((f) => {
              const s = state(f);
              const d = decisions[f.field];
              return (
                <div key={f.field} className={cn("border-b border-slate-100 px-4 py-3", s === "match" && "bg-emerald-50/60", s === "differs" && !d && "bg-red-50/70")}>
                  <div className="grid grid-cols-[1fr_1fr_1fr] items-center gap-2 text-sm">
                    <span className="font-medium text-slate-700">{f.label}</span>
                    <TextInput className={cn("h-8 bg-white font-mono", s === "differs" && "border-red-300")} value={paper[f.field] ?? ""} onChange={(e) => setPaper((p) => ({ ...p, [f.field]: e.target.value }))} placeholder="type from paper" />
                    <span className={cn("font-mono", s === "match" ? "text-emerald-700" : s === "differs" ? "text-red-700" : "text-slate-700")}>{f.system || "—"}</span>
                  </div>
                  {s === "differs" && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-red-700">Paper {paper[f.field]} | system {f.system}</span>
                      {f.canUse && <Button size="sm" variant="outline" disabled={pending} onClick={() => run(applyPaperValue(review.recordType, review.recordId, f.field, paper[f.field]), () => setDecisions((x) => ({ ...x, [f.field]: { decision: "USED_PAPER" } })))}>Use the paper&apos;s value</Button>}
                      <Button size="sm" variant="outline" onClick={() => setDecisions((x) => ({ ...x, [f.field]: { decision: "KEPT_SYSTEM", note: x[f.field]?.note ?? "" } }))}>Keep the system value</Button>
                      {d?.decision === "KEPT_SYSTEM" && <TextInput className="h-8 min-w-48 flex-1" placeholder="Short note (required)" value={d.note ?? ""} onChange={(e) => setDecisions((x) => ({ ...x, [f.field]: { decision: "KEPT_SYSTEM", note: e.target.value } }))} />}
                      {d?.decision === "USED_PAPER" && <span className="text-emerald-700">Updated ✓</span>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {review.lines && (
            <div className="rounded-xl border border-slate-200 bg-white">
              <div className="grid grid-cols-2 gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs font-bold text-slate-500 uppercase"><span>On the paper</span><span>In the system</span></div>
              {review.lines.length === 0 && <p className="p-4 text-sm text-slate-400">No lines could be read from this paper.</p>}
              {review.lines.map((l) => {
                const k = `line:${l.key}`;
                const d = decisions[k];
                return (
                  <div key={l.key} className={cn("border-b border-slate-100 px-4 py-2.5 text-sm", l.status === "match" ? "bg-emerald-50/60" : !d && "bg-red-50/70")}>
                    <div className="grid grid-cols-2 gap-2">
                      <span className={l.paper ? "" : "text-red-600 italic"}>{l.paper ?? "Not on the paper"}</span>
                      <span className={l.system ? "" : "text-red-600 italic"}>{l.system ?? "Not in the system"}</span>
                    </div>
                    {l.status !== "match" && (
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                        {l.status === "differs" && review.recordType.startsWith("Fuel") && l.systemId && l.paperCents != null && (
                          <Button size="sm" variant="outline" disabled={pending} onClick={() => run(applyPaperValue("FuelPurchase", l.systemId!, "total", (l.paperCents! / 100).toFixed(2)), () => setDecisions((x) => ({ ...x, [k]: { decision: "USED_PAPER" } })))}>Use the paper&apos;s value</Button>
                        )}
                        {l.status === "paper-only" && l.addable && (
                          <>
                            <select className="rounded border border-slate-200 px-1 py-1" value={truckFor[l.key] ?? ""} onChange={(e) => setTruckFor((x) => ({ ...x, [l.key]: e.target.value }))}>
                              <option value="">Truck…</option>
                              {trucks.map((t) => <option key={t.id} value={t.id}>#{t.unitNumber}</option>)}
                            </select>
                            <Button size="sm" variant="outline" disabled={pending || !truckFor[l.key]} onClick={() => run(addFuelFromPaper({ ...l.addable!, truckId: truckFor[l.key] }), () => setDecisions((x) => ({ ...x, [k]: { decision: "USED_PAPER" } })))}>Add it</Button>
                          </>
                        )}
                        <Button size="sm" variant="outline" onClick={() => setDecisions((x) => ({ ...x, [k]: { decision: "KEPT_SYSTEM", note: x[k]?.note ?? "" } }))}>Keep the system value</Button>
                        {d?.decision === "KEPT_SYSTEM" && <TextInput className="h-8 min-w-48 flex-1" placeholder="Short note (required)" value={d.note ?? ""} onChange={(e) => setDecisions((x) => ({ ...x, [k]: { decision: "KEPT_SYSTEM", note: e.target.value } }))} />}
                        {d?.decision === "USED_PAPER" && <span className="text-emerald-700">Done ✓</span>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-sm text-slate-600">
              {review.checked?.at ? <>Checked by <b>{review.checked.by}</b> on {fmtDateTime(review.checked.at)}.</> : "Not checked yet."}
              {!allExplained && " Explain or fix every red field first."}
            </p>
            <div className="flex gap-2">
              <Link href={review.href}><Button variant="outline">Open the record</Button></Link>
              <Button disabled={pending || !allExplained} onClick={finish} className="gap-1.5">{pending ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />} Checked</Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
