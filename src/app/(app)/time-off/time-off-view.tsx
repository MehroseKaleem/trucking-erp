"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import type { TimeOffRequest } from "@prisma/client";
import { PageHeader, TableCard, Td, Th } from "@/components/common/page-header";
import { Field, TextInput } from "@/components/common/form";
import { Button } from "@/components/ui/button";
import { decideTimeOff, requestTimeOff } from "@/app/actions/time-off";
import { fmtDay, todayInCompanyTz } from "@/lib/dates";

export function TimeOffView({ rows, canDecide }: { rows: TimeOffRequest[]; canDecide: boolean }) {
  const [from, setFrom] = useState(todayInCompanyTz());
  const [to, setTo] = useState(todayInCompanyTz());
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();
  const run = (p: Promise<{ ok: boolean; message?: string; error?: string }>) => start(async () => { const r = await p; if (r.ok) toast.success(r.message); else toast.error(r.error); });
  return (
    <>
      <PageHeader title="Time Off & Holidays" meta={["A person asks for time off", "The Owner approves or declines"]} />
      <section className="mb-6 flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-5">
        <Field label="First day off"><TextInput type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="Last day off"><TextInput type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <Field label="Reason" className="min-w-64 flex-1"><TextInput value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <Button disabled={pending} onClick={() => run(requestTimeOff({ startDate: from, endDate: to, reason }))}>Ask for time off</Button>
      </section>
      <TableCard>
        <table className="w-full min-w-[700px]">
          <thead><tr><Th>Person</Th><Th>Dates</Th><Th>Reason</Th><Th>Status</Th>{canDecide && <Th />}</tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={5} className="py-10 text-center text-sm text-slate-400">No requests.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id}>
                <Td className="font-semibold">{r.personName}</Td>
                <Td className="font-mono">{fmtDay(r.startDate)} – {fmtDay(r.endDate)}</Td>
                <Td>{r.reason ?? ""}</Td>
                <Td className={r.status === "APPROVED" ? "text-emerald-700" : r.status === "DECLINED" ? "text-red-600" : "text-orange-600"}>{r.status === "PENDING" ? "Waiting" : r.status === "APPROVED" ? "Approved" : "Declined"}</Td>
                {canDecide && <Td className="text-right">{r.status === "PENDING" && <><Button size="sm" disabled={pending} onClick={() => run(decideTimeOff(r.id, true))}>Approve</Button> <Button size="sm" variant="outline" disabled={pending} onClick={() => run(decideTimeOff(r.id, false))}>Decline</Button></>}</Td>}
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>
    </>
  );
}
