"use client";

import { useState } from "react";
import { Field, TextInput } from "@/components/common/form";
import { formatMoney } from "@/lib/money";

/** Planning only — nothing here is saved as a real cost. */
export function TripEstimator() {
  const [v, setV] = useState({ loaded: "700", empty: "60", loadedMph: "55", emptyMph: "60", waiting: "2", diesel: "3.75", mpg: "7", gross: "2500", driverPct: "25", dispatchPct: "4.5" });
  const n = (k: keyof typeof v) => Number(v[k]) || 0;
  const miles = n("loaded") + n("empty");
  const hours = (n("loadedMph") ? n("loaded") / n("loadedMph") : 0) + (n("emptyMph") ? n("empty") / n("emptyMph") : 0) + n("waiting");
  const fuel = n("mpg") ? (miles / n("mpg")) * n("diesel") : 0;
  const driver = (n("gross") * n("driverPct")) / 100;
  const dispatch = (n("gross") * n("dispatchPct")) / 100;
  const left = n("gross") - fuel - driver - dispatch;
  const c = (x: number) => formatMoney(Math.round(x * 100));
  const f = (k: keyof typeof v, label: string) => <Field label={label}><TextInput inputMode="decimal" className="font-mono" value={v[k]} onChange={(e) => setV((p) => ({ ...p, [k]: e.target.value }))} /></Field>;
  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
      <section className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-3">
        {f("loaded", "Loaded miles")}{f("empty", "Empty miles")}{f("waiting", "Waiting hours")}
        {f("loadedMph", "Loaded speed (mph)")}{f("emptyMph", "Empty speed (mph)")}{f("mpg", "Truck MPG")}
        {f("diesel", "Diesel price ($/gal)")}{f("gross", "Load gross ($)")}{f("driverPct", "Driver %")}{f("dispatchPct", "Dispatch %")}
      </section>
      <section className="space-y-2 rounded-xl bg-navy p-5 font-mono text-sm text-white">
        <p className="font-sans text-xs font-bold text-slate-400 uppercase">Estimate (planning only, not saved)</p>
        <p>Miles: {miles.toLocaleString()} · rate {n("gross") && miles ? c(n("gross") / miles) : "$0.00"}/mi</p>
        <p>Hours: {hours.toFixed(1)}</p>
        <p>Fuel: {c(fuel)} ({n("mpg") ? (miles / n("mpg")).toFixed(0) : 0} gal)</p>
        <p>Driver pay: {c(driver)}</p>
        <p>Dispatch: {c(dispatch)}</p>
        <p className={`border-t border-white/20 pt-2 text-lg font-bold ${left < 0 ? "text-red-400" : "text-emerald-400"}`}>What is left: {c(left)}</p>
      </section>
    </div>
  );
}
