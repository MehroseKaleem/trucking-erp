"use client";

import { ListLabel } from "@/components/common/lists-context";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowRight, CalendarDays, ChevronLeft, ChevronRight, Columns3 } from "lucide-react";
import { addDays, startOfWeek } from "date-fns";
import { formatInTimeZone } from "date-fns-tz";
import type { LoadStatus } from "@prisma/client";
import { PageHeader } from "@/components/common/page-header";
import { FilterSelect } from "@/components/common/form";
import { LOAD_STATUS_BAR, LOAD_STATUS_LABEL } from "@/components/common/status";
import { DispatchDialog, type DispatchLoad } from "@/components/loads/dispatch-dialog";
import { LoadDetails } from "@/components/loads/load-details";
import { useLoadActions } from "@/components/loads/use-load-actions";
import { cityState, customerShort, destinationOf, originOf, toDispatchLoad } from "@/components/loads/load-utils";
import { COMPANY_TZ, todayInCompanyTz } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { NEXT_STEP_CLIENT } from "./steps";
import { cn } from "@/lib/utils";
import type { DispatchResources, LoadRow } from "@/lib/queries";
import type { LoadPerms } from "../loads/loads-view";

const COLUMNS: LoadStatus[] = ["AVAILABLE", "BOOKED", "AT_PICKUP", "IN_TRANSIT", "DELIVERED", "INVOICED", "PAID"];

export function BoardView({ loads, resources, perms }: { loads: LoadRow[]; resources: DispatchResources; perms: LoadPerms }) {
  const [unit, setUnit] = useState("");
  const [view, setView] = useState<"board" | "calendar">("board");
  const [dispatching, setDispatching] = useState<DispatchLoad | null>(null);
  const [details, setDetails] = useState<LoadRow | null>(null);
  const { pending, move } = useLoadActions();

  const shown = useMemo(() => (unit ? loads.filter((l) => l.truckId === unit) : loads), [loads, unit]);

  const canMove = (to: LoadStatus) => (to === "INVOICED" || to === "PAID" ? perms.ar : perms.status);

  return (
    <>
      <PageHeader
        title="Dispatch Command Board"
        meta={["Visual Load Progression Pipeline", "Advance shipments from tender to paid"]}
        actions={
          <>
            <FilterSelect value={unit} onChange={(e) => setUnit(e.target.value)} className="w-48">
              <option value="">All Power Units</option>
              {resources.trucks.map((t) => (
                <option key={t.id} value={t.id}>Unit {t.unitNumber}</option>
              ))}
            </FilterSelect>
            <div className="flex h-11 items-center rounded-lg border border-slate-200 bg-slate-100 p-1">
              {(["board", "calendar"] as const).map((v) => (
                <button
                  key={v}
                  onClick={() => setView(v)}
                  className={cn(
                    "flex h-full items-center gap-2 rounded-md px-4 text-[15px] capitalize",
                    view === v ? "bg-white font-medium text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900",
                  )}
                >
                  {v === "board" ? <Columns3 className="size-4" /> : <CalendarDays className="size-4" />} {v}
                </button>
              ))}
            </div>
          </>
        }
      />

      {view === "board" ? (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {COLUMNS.map((status) => {
            const items = shown.filter((l) => l.status === status);
            const total = items.reduce((s, l) => s + l.rateCents, 0);
            return (
              <section key={status} className="flex flex-col rounded-xl border border-slate-200 bg-slate-100/60 p-4">
                <header className="mb-3 flex items-center justify-between border-b border-slate-200 pb-3">
                  <div className="flex items-center gap-2">
                    <span className={cn("h-4 w-1 rounded-full", LOAD_STATUS_BAR[status])} />
                    <h2 className="font-bold text-slate-900">{LOAD_STATUS_LABEL[status]}</h2>
                    <span className="rounded-md border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-600">{items.length}</span>
                  </div>
                  <span className="font-mono text-xs text-slate-500">{formatMoney(total)}</span>
                </header>
                <div className="flex flex-1 flex-col gap-3">
                  {items.length === 0 && (
                    <div className="rounded-lg border border-dashed border-slate-200 bg-transparent py-6 text-center text-sm text-slate-400">
                      No loads in {LOAD_STATUS_LABEL[status].toLowerCase()}
                    </div>
                  )}
                  {items.map((l) => {
                    const next = NEXT_STEP_CLIENT[l.status];
                    return (
                      <article key={l.id} data-tilt="5" className="rounded-xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.3)]">
                        <button onClick={() => setDetails(l)} className="flex w-full items-baseline justify-between text-left">
                          <span className="font-mono font-bold text-slate-900 hover:underline">{l.loadNumber}</span>
                          <span className="font-mono font-bold text-slate-900">{formatMoney(l.rateCents)}</span>
                        </button>
                        <p className="mt-1 truncate text-sm">
                          <span className="text-slate-900">{customerShort(l)}</span>
                          {l.commodity && (
                            <>
                              <span className="text-slate-400"> · </span>
                              <span className="text-slate-500">{l.commodity}</span>
                            </>
                          )}
                        </p>
                        <div className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                          <p className="text-slate-900">{cityState(originOf(l))}</p>
                          <p className="my-0.5 flex items-center gap-0.5 text-xs text-slate-400">
                            <ArrowDown className="size-3" />
                            {l.totalMiles} mi
                          </p>
                          <p className="text-slate-900">{cityState(destinationOf(l))}</p>
                        </div>
                        <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2 text-sm">
                          <span className="text-slate-500"><ListLabel kind="EQUIPMENT_TYPE" code={l.equipmentType} /></span>
                          <span className="text-slate-500">{l.truck ? `Unit ${l.truck.unitNumber}` : "No unit"}</span>
                        </div>
                        {l.status === "AVAILABLE" && perms.dispatch && (
                          <button
                            onClick={() => setDispatching(toDispatchLoad(l))}
                            className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 py-2 text-sm font-medium text-white hover:bg-slate-700"
                          >
                            Assign driver &amp; dispatch <ArrowRight className="size-4" />
                          </button>
                        )}
                        {next && canMove(next) && (
                          <button
                            disabled={pending}
                            onClick={() => move(l.id, next, next === "DELIVERED" ? `Mark ${l.loadNumber} delivered? A driver settlement will be created.` : undefined)}
                            className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 py-2 text-sm text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                          >
                            Move to {LOAD_STATUS_LABEL[next].toLowerCase()} <ArrowRight className="size-4" />
                          </button>
                        )}
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <CalendarView loads={shown} onOpen={setDetails} />
      )}

      <DispatchDialog load={dispatching} resources={resources} open={!!dispatching} onOpenChange={(o) => !o && setDispatching(null)} />
      <LoadDetails load={details} open={!!details} onOpenChange={(o) => !o && setDetails(null)} />
    </>
  );
}

function CalendarView({ loads, onOpen }: { loads: LoadRow[]; onOpen: (l: LoadRow) => void }) {
  const today = todayInCompanyTz();
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date(`${today}T12:00:00`), { weekStartsOn: 1 }));
  const days = Array.from({ length: 14 }, (_, i) => addDays(weekStart, i));
  const key = (d: Date | string) => formatInTimeZone(new Date(d), COMPANY_TZ, "yyyy-MM-dd");
  const localKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="mb-4 flex items-center justify-between">
        <button onClick={() => setWeekStart((w) => addDays(w, -7))} className="rounded-md border border-slate-200 p-2 hover:bg-slate-50" aria-label="Previous week">
          <ChevronLeft className="size-4" />
        </button>
        <p className="text-sm font-semibold text-slate-800">
          Pickups · {weekStart.toLocaleDateString("en-US", { month: "short", day: "numeric" })} – {addDays(weekStart, 13).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
        </p>
        <button onClick={() => setWeekStart((w) => addDays(w, 7))} className="rounded-md border border-slate-200 p-2 hover:bg-slate-50" aria-label="Next week">
          <ChevronRight className="size-4" />
        </button>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-7">
        {days.map((d) => {
          const k = localKey(d);
          const items = loads.filter((l) => key(l.pickupDate) === k);
          return (
            <div key={k} className={cn("min-h-28 rounded-lg border p-2", k === today ? "border-emerald-400 bg-emerald-50/40" : "border-slate-200")}>
              <p className="mb-1 text-xs font-semibold text-slate-500">
                {d.toLocaleDateString("en-US", { weekday: "short" })} {d.getMonth() + 1}/{d.getDate()}
              </p>
              <div className="space-y-1">
                {items.map((l) => (
                  <button key={l.id} onClick={() => onOpen(l)} className="block w-full rounded-md bg-slate-50 px-2 py-1 text-left text-xs hover:bg-slate-100">
                    <span className="flex items-center gap-1.5">
                      <span className={cn("size-1.5 rounded-full", LOAD_STATUS_BAR[l.status])} />
                      <span className="font-mono font-bold">{l.loadNumber}</span>
                    </span>
                    <span className="block truncate text-slate-500">{originOf(l)?.city} → {destinationOf(l)?.city}</span>
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
