"use client";

import { ListLabel } from "@/components/common/lists-context";

import { CardTable } from "@/components/common/table-card";
import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { DispatchDialog, type DispatchLoad } from "@/components/loads/dispatch-dialog";
import { PRIMARY_ACTION, useLoadActions } from "@/components/loads/use-load-actions";
import { cityState, destinationOf, originOf, toDispatchLoad } from "@/components/loads/load-utils";
import { LoadStatusText } from "@/components/common/status";
import { Td, Th } from "@/components/common/page-header";
import { formatMoney } from "@/lib/money";
import type { DispatchResources, LoadRow } from "@/lib/queries";

/** "Active Freight Movements" table from the demo, with the next action for each load. */
export function ActiveFreight({
  loads,
  resources,
  perms,
}: {
  loads: LoadRow[];
  resources: DispatchResources;
  perms: { dispatch: boolean; status: boolean; ar: boolean };
}) {
  const [dispatching, setDispatching] = useState<DispatchLoad | null>(null);
  const { pending, move } = useLoadActions();

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <header className="flex items-start justify-between gap-3 p-5 md:px-7">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Active Freight Movements</h2>
          <p className="text-sm text-slate-500">Currently dispatched or delivering loads</p>
        </div>
        <Link href="/loads" className="flex shrink-0 items-center gap-1 text-sm font-medium text-slate-800 hover:underline">
          View All Loads <ArrowRight className="size-4" />
        </Link>
      </header>
      <CardTable>
        <table className="w-full min-w-[720px]">
          <thead>
            <tr>
              <Th>Load #</Th><Th>Origin &amp; Destination</Th><Th>Equipment / Cargo</Th><Th>Driver / Truck</Th>
              <Th className="text-right">Gross Rate</Th><Th>Status</Th>
            </tr>
          </thead>
          <tbody>
            {loads.length === 0 && (
              <tr><td colSpan={6} className="border-t border-slate-100 py-10 text-center text-sm text-slate-400">No loads yet.</td></tr>
            )}
            {loads.map((l) => {
              const step = PRIMARY_ACTION[l.status];
              const canStep = step && (step.perm === "ar:edit" ? perms.ar : perms.status);
              return (
                <tr key={l.id} className="hover:bg-slate-50/60">
                  <Td className="font-mono font-bold whitespace-nowrap text-slate-900">{l.loadNumber}</Td>
                  <Td className="max-w-[220px]">
                    <p className="text-slate-900">{cityState(originOf(l))} <span className="text-slate-400">→</span> {cityState(destinationOf(l))}</p>
                    <p className="font-mono text-xs text-slate-500">{l.totalMiles} total mi ({l.loadedMiles} loaded)</p>
                  </Td>
                  <Td className="max-w-[200px]">
                    <p className="text-slate-900"><ListLabel kind="EQUIPMENT_TYPE" code={l.equipmentType} /></p>
                    <p className="truncate text-xs text-slate-500">{l.commodity ?? "—"}</p>
                  </Td>
                  <Td>
                    {l.truck ? (
                      <>
                        <p className="text-slate-900">Unit {l.truck.unitNumber}</p>
                        <p className="text-xs text-slate-500">{l.driver?.name ?? "Assigned"}</p>
                      </>
                    ) : (
                      <span className="text-sm text-slate-400 italic">Needs driver</span>
                    )}
                  </Td>
                  <Td className="text-right font-mono font-bold whitespace-nowrap">{formatMoney(l.rateCents)}</Td>
                  <Td>
                    <LoadStatusText status={l.status} />
                    <div className="mt-1.5">
                    {l.status === "AVAILABLE" && perms.dispatch && (
                      <button onClick={() => setDispatching(toDispatchLoad(l))} className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-white hover:bg-slate-700">
                        Open Dispatch
                      </button>
                    )}
                    {step && canStep && (
                      <button
                        disabled={pending}
                        onClick={() => move(l.id, step.to, step.to === "DELIVERED" ? `Mark ${l.loadNumber} delivered? A driver settlement will be created.` : undefined)}
                        className="rounded-md bg-emerald-50 px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                      >
                        {step.label}
                      </button>
                    )}
                    </div>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </CardTable>
      <DispatchDialog load={dispatching} resources={resources} open={!!dispatching} onOpenChange={(o) => !o && setDispatching(null)} />
    </section>
  );
}
