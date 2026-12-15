"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Modal } from "@/components/common/modal";
import { LoadStatusText, EQUIPMENT_LABEL } from "@/components/common/status";
import { getLoadHistory, type LoadHistoryEntry } from "@/app/actions/loads";
import { fmtDateTime, fmtAppt } from "@/lib/dates";
import { formatMoney, formatNumber, formatPerMile } from "@/lib/money";
import { payTermsLabel } from "@/lib/pay";
import type { LoadRow } from "@/lib/queries";
import { cityState, destinationOf, originOf } from "./load-utils";

export function LoadDetails({ load, open, onOpenChange }: { load: LoadRow | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const [history, setHistory] = useState<LoadHistoryEntry[] | null>(null);

  useEffect(() => {
    if (!open || !load) return;
    setHistory(null);
    getLoadHistory(load.id).then(setHistory).catch(() => setHistory([]));
  }, [open, load]);

  if (!load) return null;
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={`${load.loadNumber} · ${cityState(originOf(load))} → ${cityState(destinationOf(load))}`}
      description={`${load.customer.name}${load.brokerLoadNumber ? ` · #${load.brokerLoadNumber}` : ""}${load.rateConNumber ? ` · ${load.rateConNumber}` : ""}`}
      size="lg"
    >
      <div className="grid gap-6 md:grid-cols-2">
        <section className="space-y-3 text-sm">
          <Item label="Status"><LoadStatusText status={load.status} /></Item>
          <Item label="Equipment / cargo">{EQUIPMENT_LABEL[load.equipmentType]} · {formatNumber(load.weightLbs)} lbs {load.commodity ? ` · ${load.commodity}` : ""}{load.temperature ? ` · ${load.temperature}` : ""}</Item>
          <Item label="Miles"><span className="font-mono">{load.totalMiles} total · {load.loadedMiles} loaded · {load.totalMiles - load.loadedMiles} dh</span></Item>
          <Item label="Customer rate"><span className="font-mono">{formatMoney(load.rateCents)} ({formatPerMile(load.rateCents, load.totalMiles)})</span></Item>
          {load.fuelAdvanceCents > 0 && <Item label="Fuel advance"><span className="font-mono">{formatMoney(load.fuelAdvanceCents)}</span></Item>}
          <Item label="Driver / truck">{load.driver ? `${load.driver.name} · Unit ${load.truck?.unitNumber ?? "—"}${load.trailer ? ` · ${load.trailer.unitNumber}` : ""}` : "Unassigned"}</Item>
          {load.lockedPayMethod && load.lockedPayRate != null && (
            <Item label="Pay locked at dispatch">{payTermsLabel({ payMethod: load.lockedPayMethod, payRate: load.lockedPayRate }).main}</Item>
          )}
          <Item label="Dispatcher">{load.dispatcher?.name ?? "—"}</Item>
          {load.invoice && <Item label="Invoice">{load.invoice.number} · {load.invoice.status === "PAID" ? "Paid" : "Unpaid"}</Item>}
          {load.settlement && <Item label="Driver settlement">{formatMoney(load.settlement.netCents)} net · {load.settlement.status === "PAID" ? "Paid" : "Due"}</Item>}
          {load.notes && <Item label="Notes">{load.notes}</Item>}
        </section>

        <section>
          <p className="mb-3 text-xs font-bold tracking-wider text-slate-600 uppercase">Trip itinerary ({load.stops.length} stops)</p>
          <ol className="relative space-y-4 border-l-2 border-slate-200 pl-5">
            {load.stops.map((s) => (
              <li key={s.id} className="relative">
                <span className={`absolute top-1 -left-[27px] size-3 rounded-full ring-4 ring-panel ${s.completedAt ? "bg-emerald-500" : "bg-slate-300"}`} />
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <p className={`text-xs font-bold ${s.type === "PICKUP" ? "text-emerald-700" : "text-blue-700"}`}>
                    STOP #{s.sequence}: {s.type}
                  </p>
                  <p className="font-mono text-xs text-slate-500">{fmtAppt(s)}</p>
                </div>
                <p className="font-semibold text-slate-900">{s.facilityName ?? `${s.city}, ${s.state}`}</p>
                <p className="text-sm text-slate-500">{[s.address, `${s.city}, ${s.state} ${s.zip ?? ""}`.trim()].filter(Boolean).join(", ")}</p>
                {s.contactName && <p className="text-sm text-slate-600">Contact: {s.contactName}{s.contactPhone ? ` (${s.contactPhone})` : ""}</p>}
              </li>
            ))}
          </ol>
        </section>
      </div>

      <section className="mt-6 border-t border-slate-200 pt-5">
        <p className="mb-3 text-xs font-bold tracking-wider text-slate-600 uppercase">Audit log</p>
        {history === null ? (
          <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="size-4 animate-spin" /> Loading…</p>
        ) : history.length === 0 ? (
          <p className="text-sm text-slate-500">No recorded changes yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {history.map((h) => (
              <li key={h.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span className="text-slate-800">{h.summary}</span>
                <span className="text-xs text-slate-500">{h.userName} · {fmtDateTime(h.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Modal>
  );
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[150px_1fr] gap-3">
      <span className="text-slate-500">{label}</span>
      <span className="text-slate-900">{children}</span>
    </div>
  );
}
