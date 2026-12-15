"use client";

import { Logo } from "@/components/common/logo";
import { ShaderBackground } from "@/components/fx/shader-background";
import { useState, useTransition } from "react";
import { AlertTriangle, Camera, CircleCheck, DollarSign, Loader2, Phone, Truck, Upload } from "lucide-react";
import { toast } from "sonner";
import type { LoadStatus, PayMethod, Prisma, TaxClass } from "@prisma/client";
import { changeLoadStatus } from "@/app/actions/loads";
import { logout, switchPersona } from "@/app/actions/auth";
import { fmtAppt } from "@/lib/dates";
import { formatMoney, formatNumber } from "@/lib/money";
import { payTermsLabel } from "@/lib/pay";
import { cn } from "@/lib/utils";

type ActiveLoad = Prisma.LoadGetPayload<{ include: { stops: true; customer: { select: { name: true } } } }>;
type SettlementRow = Prisma.SettlementGetPayload<{ include: { load: { select: { loadNumber: true } } } }>;

const STEP: Partial<Record<LoadStatus, { to: LoadStatus; label: string }>> = {
  BOOKED: { to: "AT_PICKUP", label: "Arrived at Pickup" },
  AT_PICKUP: { to: "IN_TRANSIT", label: "Loaded & Departed Pickup" },
  IN_TRANSIT: { to: "DELIVERED", label: "Arrived & Delivered Cargo" },
};
const BADGE: Partial<Record<LoadStatus, string>> = { BOOKED: "BOOKED", AT_PICKUP: "AT PICKUP", IN_TRANSIT: "IN TRANSIT" };

export function DriverPortal({
  ownerId,
  driver,
  load,
  settlements,
}: {
  /** Set only when an Owner is previewing this portal; enables "Exit to ERP". */
  ownerId: string | null;
  driver: {
    name: string; taxClass: TaxClass; cdlNumber: string; hosHoursLeft: number; currentLocation: string | null;
    truck: { unitNumber: string; make: string; model: string; year: number | null } | null; payMethod: PayMethod; payRate: number;
  };
  load: ActiveLoad | null;
  settlements: SettlementRow[];
}) {
  const [tab, setTab] = useState<"trip" | "earnings" | "tools">("trip");
  const [pending, start] = useTransition();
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

  const due = settlements.filter((s) => s.status === "DUE").reduce((a, s) => a + s.netCents, 0);
  const paid = settlements.filter((s) => s.status === "PAID").reduce((a, s) => a + s.netCents, 0);

  return (
    <div className="min-h-dvh">
      <ShaderBackground intensity={0.85} horizon={0.22} />
      <div className="mx-auto flex min-h-dvh max-w-[420px] flex-col border-x border-white/10 bg-ink/40 text-white sm:max-w-[680px]">
        <header className="flex items-start justify-between border-b border-white/10 bg-ink/70 px-6 py-6 backdrop-blur-xl">
          <div>
            <Logo size={44} className="mb-3 ring-1 ring-white/10" />
            <p className="text-xs font-bold tracking-wider text-lime">DRIVER IN-CAB PORTAL</p>
            <p className="mt-1 text-xl font-bold">{driver.name}</p>
            <p className="mt-1 font-mono text-sm text-slate-400">{driver.taxClass === "W2" ? "W2" : "1099"} · CDL #{driver.cdlNumber}</p>
          </div>
          {ownerId ? (
            <button onClick={() => start(() => switchPersona({ userId: ownerId }))} className="rounded-md border border-white/15 bg-white/5 px-3 py-1.5 text-sm hover:bg-white/10">
              Exit to ERP
            </button>
          ) : (
            <form action={logout}>
              <button className="rounded-md border border-white/15 bg-white/5 px-3 py-1.5 text-sm hover:bg-white/10">Sign out</button>
            </form>
          )}
        </header>

        <main className="flex-1 space-y-5 overflow-y-auto px-5 py-6 pb-28">
          {tab === "trip" &&
            (load ? (
              <>
                <section className="rounded-2xl border border-white/10 bg-panel/80 backdrop-blur-md p-6">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-mono font-bold text-lime">{load.loadNumber}</p>
                      <p className="mt-1 text-xl font-bold">{load.commodity ?? "Freight Load"}</p>
                    </div>
                    <span className="rounded-md border border-lime/40 bg-lime/10 px-2 py-1 text-xs font-bold text-lime">{BADGE[load.status]}</span>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-4 border-t border-white/10 pt-4">
                    <div>
                      <p className="text-xs text-slate-400">Total Trip Miles</p>
                      <p className="font-mono font-bold">{load.totalMiles} mi <span className="whitespace-nowrap">({load.loadedMiles} loaded)</span></p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Cargo Weight</p>
                      <p className="font-mono font-bold">{formatNumber(load.weightLbs)} lbs</p>
                    </div>
                  </div>
                  {step && (
                    <button
                      onClick={advance}
                      disabled={pending}
                      className="mt-5 flex w-full items-center justify-center gap-3 rounded-xl bg-lime py-4 text-lg font-semibold text-ink hover:bg-lime-dim disabled:opacity-60"
                    >
                      {pending ? <Loader2 className="size-6 animate-spin" /> : <CircleCheck className="size-6" />} {step.label}
                    </button>
                  )}
                </section>

                <section className="rounded-2xl border border-white/10 bg-panel/80 backdrop-blur-md p-6">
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
                        {s.contactName && (
                          <a href={s.contactPhone ? `tel:${s.contactPhone}` : undefined} className="text-sm text-slate-300">
                            Contact: {s.contactName}{s.contactPhone ? ` (${s.contactPhone})` : ""}
                          </a>
                        )}
                      </li>
                    ))}
                  </ol>
                </section>

                <section className="rounded-2xl border border-white/10 bg-panel/80 backdrop-blur-md p-6">
                  <p className="mb-4 font-bold tracking-wide">CAPTURE DOCUMENTS &amp; PROOF OF DELIVERY</p>
                  <div className="grid grid-cols-2 gap-3">
                    <DocButton icon={<Camera className="size-6 text-lime" />} title="Snap Signed POD" sub="Stamp & Camera" />
                    <DocButton icon={<Upload className="size-6 text-blue-400" />} title="Upload Scale / Lumper" sub="PDF / Image" />
                  </div>
                </section>
              </>
            ) : (
              <section className="rounded-2xl border border-white/10 bg-panel/80 backdrop-blur-md p-8 text-center">
                <Truck className="mx-auto size-10 text-slate-500" />
                <p className="mt-3 text-lg font-semibold">No active trip</p>
                <p className="mt-1 text-sm text-slate-400">You&apos;re available{driver.currentLocation ? ` in ${driver.currentLocation}` : ""}. Dispatch will assign your next load.</p>
              </section>
            ))}

          {tab === "earnings" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl border border-white/10 bg-panel/80 backdrop-blur-md p-5">
                  <p className="text-xs text-slate-400">Pay due</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-lime">{formatMoney(due)}</p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-panel/80 backdrop-blur-md p-5">
                  <p className="text-xs text-slate-400">Paid (recent)</p>
                  <p className="mt-1 font-mono text-2xl font-bold">{formatMoney(paid)}</p>
                </div>
              </div>
              <p className="text-sm text-slate-400">Pay terms: {payTermsLabel(driver).main}</p>
              <ul className="divide-y divide-white/10 rounded-2xl border border-white/10 bg-panel">
                {settlements.length === 0 && <li className="p-5 text-sm text-slate-400">No settlements yet.</li>}
                {settlements.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-3 p-4">
                    <div>
                      <p className="font-mono font-bold">{s.load?.loadNumber ?? "Adjustment"}</p>
                      <p className="text-xs text-slate-400">
                        {s.miles} mi · gross {formatMoney(s.grossCents)}{s.advanceCents ? ` · advance -${formatMoney(s.advanceCents)}` : ""}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono font-bold">{formatMoney(s.netCents)}</p>
                      <p className={cn("text-xs font-semibold", s.status === "PAID" ? "text-lime" : "text-amber-400")}>{s.status === "PAID" ? "Paid" : "Due"}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}

          {tab === "tools" && (
            <>
              <section className="rounded-2xl border border-white/10 bg-panel/80 backdrop-blur-md p-6">
                <p className="text-xs text-slate-400">Hours of service left today</p>
                <p className="mt-1 font-mono text-3xl font-bold">{driver.hosHoursLeft.toFixed(1)} hrs</p>
                <p className="mt-2 text-sm text-slate-400">Current location: {driver.currentLocation ?? "—"}</p>
              </section>
              <section className="rounded-2xl border border-white/10 bg-panel/80 backdrop-blur-md p-6">
                <p className="text-xs text-slate-400">Assigned truck</p>
                <p className="mt-1 text-lg font-semibold">{driver.truck ? `Unit ${driver.truck.unitNumber} · ${driver.truck.year ?? ""} ${driver.truck.make} ${driver.truck.model}` : "None"}</p>
              </section>
              <a href="tel:+18175550100" className="flex items-center justify-center gap-2 rounded-2xl border border-white/10 bg-panel/80 backdrop-blur-md p-5 font-semibold hover:bg-panel-2">
                <Phone className="size-5 text-lime" /> Call Dispatch
              </a>
              <a href="tel:+18175550199" className="flex items-center justify-center gap-2 rounded-2xl border border-red-500/40 bg-red-500/10 p-5 font-semibold text-red-300 hover:bg-red-500/20">
                <AlertTriangle className="size-5" /> Report Breakdown / Emergency
              </a>
            </>
          )}
        </main>

        <nav className="fixed bottom-0 left-1/2 grid w-full max-w-[420px] -translate-x-1/2 grid-cols-3 border-t border-white/10 bg-ink/75 backdrop-blur-xl sm:max-w-[680px]">
          {([
            ["trip", "Active Trip", Truck],
            ["earnings", "My Earnings", DollarSign],
            ["tools", "Driver Tools", AlertTriangle],
          ] as const).map(([k, label, Icon]) => (
            <button key={k} onClick={() => setTab(k)} className={cn("flex flex-col items-center gap-1 py-3 text-sm", tab === k ? "font-semibold text-lime" : "text-slate-400")}>
              <Icon className="size-6" /> {label}
            </button>
          ))}
        </nav>
      </div>
    </div>
  );
}

function DocButton({ icon, title, sub }: { icon: React.ReactNode; title: string; sub: string }) {
  return (
    <button
      onClick={() => toast.info("Document upload is planned for a later release.")}
      className="flex flex-col items-center gap-1 rounded-xl border border-white/10 bg-ink-2 px-3 py-5 text-center hover:bg-panel-2"
    >
      {icon}
      <span className="mt-1 font-semibold">{title}</span>
      <span className="text-xs text-slate-400">{sub}</span>
    </button>
  );
}
