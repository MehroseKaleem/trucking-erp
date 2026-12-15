"use client";

import { Logo } from "@/components/common/logo";
import { ShaderBackground } from "@/components/fx/shader-background";
import { useState, useTransition } from "react";
import Link from "next/link";
import { AlertTriangle, CalendarDays, CircleCheck, DollarSign, Eye, FileText, Loader2, MoreHorizontal, Phone, Printer, Truck } from "lucide-react";
import { toast } from "sonner";
import type { LoadStatus, PayLine, PayMethod, PayStatement, Prisma, Task, TimeOffRequest } from "@prisma/client";
import { changeLoadStatus } from "@/app/actions/loads";
import { logout, switchPersona } from "@/app/actions/auth";
import { requestTimeOff } from "@/app/actions/time-off";
import { useHosEnabled } from "@/components/common/lists-context";
import { useDocViewer } from "@/components/common/doc-viewer";
import { UploadForm } from "@/components/common/papers-panel";
import { TruckSizeCard } from "@/components/loads/dispatch-dialog";
import { NotificationBell } from "@/components/shell/notification-bell";
import { fmtAppt, fmtDay, todayInCompanyTz } from "@/lib/dates";
import { formatMoney, formatNumber } from "@/lib/money";
import { payTermsLabel } from "@/lib/pay";
import { LINE_KIND_LABEL } from "@/lib/pay-schedule";
import { cn } from "@/lib/utils";

type ActiveLoad = Prisma.LoadGetPayload<{ include: { stops: true; customer: { select: { name: true } }; trailer: { select: { id: true; unitNumber: true } }; truck: { select: { id: true; unitNumber: true } } } }>;
type DueRow = Prisma.SettlementGetPayload<{ include: { load: { select: { loadNumber: true } } } }>;
type StRow = PayStatement & { lines: PayLine[] };
type Paper = { id: string; name: string; category: string; mimeType: string | null; expiresAt: string | null; group: string };
type TruckInfo = Parameters<typeof TruckSizeCard>[0]["truck"] & { year: number | null };

const STEP: Partial<Record<LoadStatus, { to: LoadStatus; label: string }>> = {
  BOOKED: { to: "AT_PICKUP", label: "Arrived at Pickup" },
  AT_PICKUP: { to: "IN_TRANSIT", label: "Loaded & Departed Pickup" },
  IN_TRANSIT: { to: "DELIVERED", label: "Arrived & Delivered Cargo" },
};
const BADGE: Partial<Record<LoadStatus, string>> = { BOOKED: "BOOKED", AT_PICKUP: "AT PICKUP", IN_TRANSIT: "IN TRANSIT" };

export function DriverPortal({
  ownerId, driverId, dispatchPhone, driver, load, due, statements, papers, tasks, timeOff,
}: {
  /** Set only when an Owner is previewing this portal; enables "Exit to ERP". */
  ownerId: string | null;
  driverId: string;
  dispatchPhone: string | null;
  driver: { name: string; cdlNumber: string; hosHoursLeft: number; currentLocation: string | null; truck: TruckInfo | null; payMethod: PayMethod; payRate: number };
  load: ActiveLoad | null;
  due: DueRow[];
  statements: StRow[];
  papers: Paper[];
  tasks: Task[];
  timeOff: TimeOffRequest[];
}) {
  const [tab, setTab] = useState<"trip" | "earnings" | "papers" | "more">("trip");
  const [pending, start] = useTransition();
  const [uploading, setUploading] = useState<"Load" | "Driver" | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const hosOn = useHosEnabled();
  const viewer = useDocViewer();
  const step = load ? STEP[load.status] : undefined;

  const advance = () => {
    if (!load || !step) return;
    if (step.to === "DELIVERED" && !window.confirm("Confirm the cargo has been delivered and signed for?")) return;
    start(async () => {
      const res = await changeLoadStatus(load.id, step.to);
      if (res.ok) toast.success(res.message);
      else toast.error(res.error);
    });
  };

  const dueTotal = due.reduce((a, s) => a + s.netCents, 0) + statements.filter((s) => s.status !== "PAID").reduce((a, s) => a + s.netCents, 0);
  const paidTotal = statements.filter((s) => s.status === "PAID").reduce((a, s) => a + s.netCents, 0);
  const groups = [...new Set(papers.map((p) => p.group))];

  return (
    <div className="min-h-dvh">
      <ShaderBackground intensity={0.85} horizon={0.22} />
      <div className="mx-auto flex min-h-dvh max-w-[420px] flex-col border-x border-white/10 bg-ink/40 text-white sm:max-w-[680px]">
        <header className="flex items-start justify-between border-b border-white/10 bg-ink/70 px-6 py-6 backdrop-blur-xl">
          <div>
            <Logo size={44} className="mb-3 ring-1 ring-white/10" />
            <p className="text-xs font-bold tracking-wider text-lime">DRIVER IN-CAB PORTAL</p>
            <p className="mt-1 text-xl font-bold">{driver.name}</p>
            <p className="mt-1 font-mono text-sm text-slate-400">1099 contractor · CDL #{driver.cdlNumber}</p>
          </div>
          <div className="flex items-center gap-2">
            <NotificationBell initialUnread={tasks.length} />
            {ownerId ? (
              <button onClick={() => start(() => switchPersona({ userId: ownerId }))} className="rounded-md border border-white/15 bg-white/5 px-3 py-1.5 text-sm hover:bg-white/10">Exit to ERP</button>
            ) : (
              <form action={logout}><button className="rounded-md border border-white/15 bg-white/5 px-3 py-1.5 text-sm hover:bg-white/10">Sign out</button></form>
            )}
          </div>
        </header>

        <main className="flex-1 space-y-5 overflow-y-auto px-5 py-6 pb-28">
          {tab === "trip" &&
            (load ? (
              <>
                <section className="rounded-2xl border border-white/10 bg-panel/80 p-6 backdrop-blur-md">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-mono font-bold text-lime">{load.loadNumber}</p>
                      <p className="mt-1 text-xl font-bold">{load.commodity ?? "Freight Load"}</p>
                      <p className="text-sm text-slate-400">Unit {load.truck?.unitNumber ?? "—"}{load.trailer ? ` · ${load.trailer.unitNumber}` : ""}{load.temperature ? ` · set temp ${load.temperature}` : ""}</p>
                    </div>
                    <span className="rounded-md border border-lime/40 bg-lime/10 px-2 py-1 text-xs font-bold text-lime">{BADGE[load.status]}</span>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-4 border-t border-white/10 pt-4">
                    <div><p className="text-xs text-slate-400">Total Trip Miles</p><p className="font-mono font-bold">{load.totalMiles} mi <span className="whitespace-nowrap">({load.loadedMiles} loaded)</span></p></div>
                    <div><p className="text-xs text-slate-400">Cargo Weight</p><p className="font-mono font-bold">{formatNumber(load.weightLbs)} lbs</p></div>
                  </div>
                  {step && (
                    <button onClick={advance} disabled={pending} className="mt-5 flex w-full items-center justify-center gap-3 rounded-xl bg-lime py-4 text-lg font-semibold text-ink hover:bg-lime-dim disabled:opacity-60">
                      {pending ? <Loader2 className="size-6 animate-spin" /> : <CircleCheck className="size-6" />} {step.label}
                    </button>
                  )}
                </section>

                <section className="rounded-2xl border border-white/10 bg-panel/80 p-6 backdrop-blur-md">
                  <p className="mb-4 font-bold tracking-wide">TRIP ITINERARY ({load.stops.length} STOPS)</p>
                  <ol className="relative space-y-6 border-l-2 border-line pl-6">
                    {load.stops.map((s) => (
                      <li key={s.id} className="relative">
                        <span className={cn("absolute top-1 -left-[33px] size-4 rounded-full ring-4 ring-panel", s.completedAt ? "bg-emerald-500" : "bg-slate-400")} />
                        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                          <p className={cn("font-bold", s.completedAt ? "text-lime" : "text-slate-300")}>STOP #{s.sequence}: {s.type}</p>
                          <p className="font-mono text-sm text-slate-400">{fmtAppt(s)}</p>
                        </div>
                        <p className="font-semibold">{s.facilityName ?? `${s.city}, ${s.state}`}</p>
                        <p className="text-sm text-slate-400">{[s.address, `${s.city}, ${s.state} ${s.zip ?? ""}`.trim()].filter(Boolean).join(", ")}</p>
                        {s.contactName && <a href={s.contactPhone ? `tel:${s.contactPhone}` : undefined} className="text-sm text-slate-300">Contact: {s.contactName}{s.contactPhone ? ` (${s.contactPhone})` : ""}</a>}
                      </li>
                    ))}
                  </ol>
                </section>

                <section className="rounded-2xl border border-white/10 bg-panel/80 p-6 backdrop-blur-md">
                  <p className="mb-4 font-bold tracking-wide">SEND PAPERS (BOL, POD, LUMPER, TEMPERATURE PRINTOUT)</p>
                  {uploading === "Load" ? (
                    <div className="text-slate-900"><UploadForm entityType="Load" entityId={load.id} defaultCategory={load.status === "IN_TRANSIT" ? "POD" : "BOL"} onDone={(ok) => { setUploading(null); if (ok) toast.success("Sent to the office."); }} /></div>
                  ) : (
                    <button onClick={() => setUploading("Load")} className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-ink-2 py-4 font-semibold hover:bg-panel-2"><FileText className="size-5 text-lime" /> Snap or upload a paper</button>
                  )}
                </section>
              </>
            ) : (
              <section className="rounded-2xl border border-white/10 bg-panel/80 p-8 text-center backdrop-blur-md">
                <Truck className="mx-auto size-10 text-slate-500" />
                <p className="mt-3 text-lg font-semibold">No active trip</p>
                <p className="mt-1 text-sm text-slate-400">You&apos;re available{driver.currentLocation ? ` in ${driver.currentLocation}` : ""}. Dispatch will assign your next load.</p>
              </section>
            ))}

          {tab === "earnings" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl border border-white/10 bg-panel/80 p-5 backdrop-blur-md"><p className="text-xs text-slate-400">Not paid yet</p><p className="mt-1 font-mono text-2xl font-bold text-lime">{formatMoney(dueTotal)}</p></div>
                <div className="rounded-2xl border border-white/10 bg-panel/80 p-5 backdrop-blur-md"><p className="text-xs text-slate-400">Paid (recent)</p><p className="mt-1 font-mono text-2xl font-bold">{formatMoney(paidTotal)}</p></div>
              </div>
              <p className="text-sm text-slate-400">Pay: {payTermsLabel(driver).main} of each load (extra pay included). Fuel and other costs are paid by the company — only cash advance repayments are taken out.</p>
              <ul className="divide-y divide-white/10 rounded-2xl border border-white/10 bg-panel">
                {statements.length === 0 && <li className="p-5 text-sm text-slate-400">No pay statements yet.</li>}
                {statements.map((s) => (
                  <li key={s.id} className="p-4">
                    <button onClick={() => setOpen(open === s.id ? null : s.id)} className="flex w-full items-center justify-between gap-3 text-left">
                      <div>
                        <p className="font-mono font-bold">{s.number}</p>
                        <p className="text-xs text-slate-400">Week {fmtDay(s.periodStart)} – {fmtDay(s.periodEnd)} · pay date {fmtDay(s.payDate)}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-mono font-bold">{formatMoney(s.netCents)}</p>
                        <p className={cn("text-xs font-semibold", s.status === "PAID" ? "text-lime" : "text-amber-400")}>{s.status === "PAID" ? "Paid" : "Coming"}</p>
                      </div>
                    </button>
                    {open === s.id && (
                      <div className="mt-3 rounded-lg bg-ink-2 p-3 text-sm">
                        {s.lines.map((l) => <div key={l.id} className="flex justify-between gap-3 py-1"><span className="text-slate-300">{LINE_KIND_LABEL[l.kind] ?? l.kind}: {l.description}</span><span className={cn("font-mono", l.amountCents < 0 && "text-red-300")}>{formatMoney(l.amountCents)}</span></div>)}
                        <a href={`/api/statements/${s.id}/pdf`} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs text-lime"><Printer className="size-3.5" /> Print / PDF</a>
                      </div>
                    )}
                  </li>
                ))}
                {due.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-3 p-4">
                    <div><p className="font-mono font-bold">{s.load?.loadNumber ?? "Adjustment"}</p><p className="text-xs text-slate-400">Delivered — goes on your next pay statement</p></div>
                    <p className="font-mono font-bold">{formatMoney(s.netCents)}</p>
                  </li>
                ))}
              </ul>
            </>
          )}

          {tab === "papers" && (
            <>
              <div className="flex items-center justify-between gap-3">
                <p className="font-bold tracking-wide">MY DOT PAPERS</p>
                {papers.length > 0 && (
                  <a href={`/api/documents/merge?ids=${papers.map((p) => p.id).join(",")}&title=My%20DOT%20papers`} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 rounded-lg bg-lime px-3 py-2 text-sm font-semibold text-ink"><Printer className="size-4" /> Print all</a>
                )}
              </div>
              <p className="text-sm text-slate-400">Your truck, your trailer, your load, your CDL and medical card, and the company papers. Show them at a weigh station.</p>
              {groups.length === 0 && <p className="rounded-2xl border border-white/10 bg-panel p-5 text-sm text-slate-400">No papers on file yet. Ask the office to upload them.</p>}
              {groups.map((g) => (
                <section key={g} className="rounded-2xl border border-white/10 bg-panel/80 p-4 backdrop-blur-md">
                  <p className="mb-2 text-xs font-bold tracking-wider text-slate-400 uppercase">{g}</p>
                  <ul className="divide-y divide-white/10">
                    {papers.filter((p) => p.group === g).map((p) => (
                      <li key={p.id} className="flex items-center justify-between gap-3 py-2.5">
                        <div><p className="font-semibold">{p.name}</p><p className="text-xs text-slate-400">{p.category}{p.expiresAt ? ` · expires ${fmtDay(new Date(`${p.expiresAt}T00:00:00Z`))}` : ""}</p></div>
                        <button onClick={() => viewer.open({ id: p.id, name: p.name, mimeType: p.mimeType })} className="flex items-center gap-1 rounded-md bg-white/10 px-3 py-1.5 text-sm font-semibold"><Eye className="size-4" /> View</button>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </>
          )}

          {tab === "more" && (
            <>
              {tasks.length > 0 && (
                <section className="rounded-2xl border border-amber-400/30 bg-amber-400/10 p-5">
                  <p className="mb-2 font-bold">To do</p>
                  {tasks.map((t) => <p key={t.id} className="text-sm">• {t.title}{t.dueDate ? ` — ${fmtDay(t.dueDate)}` : ""}</p>)}
                  <p className="mt-2 text-xs text-slate-300">Upload the new paper below and the task closes by itself.</p>
                </section>
              )}
              <section className="rounded-2xl border border-white/10 bg-panel/80 p-5 backdrop-blur-md">
                <p className="mb-3 font-bold">Upload my CDL, medical card or other paper</p>
                {uploading === "Driver" ? <div className="text-slate-900"><UploadForm entityType="Driver" entityId={driverId} defaultCategory="Medical Card" onDone={(ok) => { setUploading(null); if (ok) toast.success("Uploaded."); }} /></div> : <button onClick={() => setUploading("Driver")} className="w-full rounded-xl border border-white/10 bg-ink-2 py-3 font-semibold">Upload a paper</button>}
              </section>
              {hosOn && (
                <section className="rounded-2xl border border-white/10 bg-panel/80 p-6 backdrop-blur-md">
                  <p className="text-xs text-slate-400">Hours of service left today</p>
                  <p className="mt-1 font-mono text-3xl font-bold">{driver.hosHoursLeft.toFixed(1)} hrs</p>
                </section>
              )}
              {driver.truck && (
                <section className="rounded-2xl border border-white/10 bg-panel/80 p-5 backdrop-blur-md">
                  <p className="mb-2 text-xs text-slate-400">My truck</p>
                  <p className="mb-3 text-lg font-semibold">Unit {driver.truck.unitNumber} · {driver.truck.year ?? ""} {driver.truck.make} {driver.truck.model}</p>
                  <TruckSizeCard truck={driver.truck} dark />
                </section>
              )}
              <TimeOffCard rows={timeOff} />
              <a href={`tel:${dispatchPhone ?? "+18175550100"}`} className="flex items-center justify-center gap-2 rounded-2xl border border-white/10 bg-panel/80 p-5 font-semibold backdrop-blur-md hover:bg-panel-2"><Phone className="size-5 text-lime" /> Call Dispatch</a>
              <a href="tel:+18175550199" className="flex items-center justify-center gap-2 rounded-2xl border border-red-500/40 bg-red-500/10 p-5 font-semibold text-red-300 hover:bg-red-500/20"><AlertTriangle className="size-5" /> Report Breakdown / Emergency</a>
              <Link href="/sms-policy" className="block text-center text-xs text-slate-500 underline">SMS text messaging policy</Link>
            </>
          )}
        </main>

        <nav className="fixed bottom-0 left-1/2 grid w-full max-w-[420px] -translate-x-1/2 grid-cols-4 border-t border-white/10 bg-ink/75 backdrop-blur-xl sm:max-w-[680px]">
          {([["trip", "Trip", Truck], ["earnings", "Earnings", DollarSign], ["papers", "DOT papers", FileText], ["more", "More", MoreHorizontal]] as const).map(([k, label, Icon]) => (
            <button key={k} onClick={() => setTab(k)} className={cn("flex flex-col items-center gap-1 py-3 text-xs", tab === k ? "font-semibold text-lime" : "text-slate-400")}>
              <Icon className="size-6" /> {label}
            </button>
          ))}
        </nav>
      </div>
    </div>
  );
}

function TimeOffCard({ rows }: { rows: TimeOffRequest[] }) {
  const [from, setFrom] = useState(todayInCompanyTz());
  const [to, setTo] = useState(todayInCompanyTz());
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();
  return (
    <section className="rounded-2xl border border-white/10 bg-panel/80 p-5 backdrop-blur-md">
      <p className="mb-3 flex items-center gap-2 font-bold"><CalendarDays className="size-4 text-lime" /> Ask for time off</p>
      <div className="grid grid-cols-2 gap-2 text-slate-900">
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="rounded-md px-2 py-2" />
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="rounded-md px-2 py-2" />
        <input placeholder="Reason (optional)" value={reason} onChange={(e) => setReason(e.target.value)} className="col-span-2 rounded-md px-2 py-2" />
      </div>
      <button disabled={pending} onClick={() => start(async () => { const r = await requestTimeOff({ startDate: from, endDate: to, reason }); if (r.ok) toast.success(r.message); else toast.error(r.error); })} className="mt-3 w-full rounded-xl bg-lime py-3 font-semibold text-ink disabled:opacity-60">Send request</button>
      {rows.length > 0 && <ul className="mt-3 space-y-1 text-sm text-slate-300">{rows.map((r) => <li key={r.id}>{fmtDay(r.startDate)} – {fmtDay(r.endDate)} · <b className={r.status === "APPROVED" ? "text-lime" : r.status === "DECLINED" ? "text-red-300" : "text-amber-300"}>{r.status.toLowerCase()}</b></li>)}</ul>}
    </section>
  );
}
