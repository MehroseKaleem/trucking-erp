"use client";

import { useState, useTransition } from "react";
import { CirclePlus, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { saveShares } from "@/app/actions/owners";
import { Field, NativeSelect, TextInput } from "./form";
import { useOptions } from "./lists-context";
import { Button } from "@/components/ui/button";
import { todayInCompanyTz } from "@/lib/dates";

type Row = { ownerId: string; pct: string; category: string };
export type CurrentShare = { ownerId: string; bps: number; category: string | null };

/**
 * Owners of a truck, trailer or the company, by %. Optional — leaving it empty is fine.
 * A cost type can have its own % (e.g. one owner pays 100% of the truck payment). Changes start on a date.
 */
export function OwnersEditor({
  scope, unitId, owners, current, canEdit, onSaved,
}: {
  scope: "TRUCK" | "TRAILER" | "COMPANY"; unitId?: string; owners: { id: string; name: string }[]; current: CurrentShare[]; canEdit: boolean; onSaved?: () => void;
}) {
  const cats = useOptions("EXPENSE_CATEGORY");
  const [rows, setRows] = useState<Row[]>(current.map((c) => ({ ownerId: c.ownerId, pct: String(c.bps / 100), category: c.category ?? "" })));
  const [from, setFrom] = useState(todayInCompanyTz());
  const [pending, start] = useTransition();
  const sum = (cat: string) => rows.filter((r) => r.category === cat).reduce((s, r) => s + (Number(r.pct) || 0), 0);
  const defaultSum = sum("");
  const set = (i: number, k: keyof Row, v: string) => setRows((p) => p.map((r, j) => (j === i ? { ...r, [k]: v } : r)));

  const save = () =>
    start(async () => {
      const res = await saveShares({ scope, unitId, from, shares: rows.filter((r) => r.ownerId && r.pct).map((r) => ({ ownerId: r.ownerId, pct: r.pct, category: r.category || undefined })) });
      if (res.ok) { (res.data?.warning ? toast.warning : toast.success)(res.message); onSaved?.(); } else toast.error(res.error);
    });

  if (!owners.length) return <p className="text-sm text-slate-500">No owners yet. Add owners on the <a href="/owners" className="font-semibold underline">Owners</a> page. Nothing is blocked without owners.</p>;

  return (
    <div className="space-y-3">
      {rows.length === 0 && <p className="text-sm text-slate-500">No owner assigned. Money on this {scope === "COMPANY" ? "company" : "unit"} shows as “No owner assigned” and still counts in the company P&amp;L.</p>}
      {rows.map((r, i) => (
        <div key={i} className="grid gap-2 sm:grid-cols-[1fr_100px_1fr_32px]">
          <NativeSelect value={r.ownerId} onChange={(e) => set(i, "ownerId", e.target.value)} disabled={!canEdit}>
            <option value="">Owner…</option>
            {owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </NativeSelect>
          <div className="relative">
            <TextInput inputMode="decimal" className="pr-7 font-mono" value={r.pct} onChange={(e) => set(i, "pct", e.target.value)} disabled={!canEdit} />
            <span className="absolute top-1/2 right-3 -translate-y-1/2 text-sm text-slate-400">%</span>
          </div>
          <NativeSelect value={r.category} onChange={(e) => set(i, "category", e.target.value)} disabled={!canEdit}>
            <option value="">All money (default)</option>
            {cats.map((c) => <option key={c.code} value={c.code}>Only {c.label}</option>)}
          </NativeSelect>
          {canEdit && <button onClick={() => setRows((p) => p.filter((_, j) => j !== i))} className="text-slate-400 hover:text-red-600" aria-label="Remove owner"><Trash2 className="size-4" /></button>}
        </div>
      ))}
      {rows.length > 0 && defaultSum !== 100 && rows.some((r) => !r.category) && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">Owners add up to {defaultSum}%, not 100%. You can still save; the rest shows as “No owner assigned”.</p>
      )}
      {canEdit && (
        <div className="flex flex-wrap items-end gap-3">
          <button onClick={() => setRows((p) => [...p, { ownerId: "", pct: "", category: "" }])} className="flex items-center gap-1.5 text-sm font-semibold text-slate-800 hover:text-slate-600">
            <CirclePlus className="size-4" /> Add owner
          </button>
          <Field label="These percentages start on" className="ml-auto w-48"><TextInput type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Button disabled={pending} onClick={save}>{pending && <Loader2 className="animate-spin" />} Save owners</Button>
        </div>
      )}
      <p className="text-xs text-slate-500">Earlier months keep the percentages that were in force then.</p>
    </div>
  );
}
