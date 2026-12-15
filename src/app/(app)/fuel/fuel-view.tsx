"use client";

import { useMemo, useState, useTransition } from "react";
import { Download, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { FuelPurchase } from "@prisma/client";
import { PageHeader, StatCard, TableCard, Td, Th } from "@/components/common/page-header";
import { Field, FilterSelect, NativeSelect, SearchInput, TextInput } from "@/components/common/form";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import { useForm } from "@/components/common/use-form";
import { downloadCsv } from "@/components/loads/load-utils";
import { deleteFuel, logFuel, type FuelInput } from "@/app/actions/costs";
import { formatMoney, formatNumber } from "@/lib/money";
import { fmtDay, todayInCompanyTz } from "@/lib/dates";

type Row = FuelPurchase & { truck: { unitNumber: string }; driver: { name: string } | null };
type TruckOpt = { id: string; unitNumber: string; odometer: number; make: string; driver: { id: string } | null };

const gal = (tenths: number) => tenths / 10;

export function FuelView({ purchases, trucks, drivers, canEdit }: { purchases: Row[]; trucks: TruckOpt[]; drivers: { id: string; name: string }[]; canEdit: boolean }) {
  const [q, setQ] = useState("");
  const [unit, setUnit] = useState("");
  const [logging, setLogging] = useState(false);
  const [pending, start] = useTransition();

  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    return purchases.filter(
      (p) => (!unit || p.truckId === unit) && (!n || [p.location, p.state, p.truck.unitNumber, p.driver?.name, p.paymentCard].filter(Boolean).join(" ").toLowerCase().includes(n)),
    );
  }, [purchases, q, unit]);

  const totalCents = rows.reduce((s, p) => s + p.totalCents, 0);
  const totalGal = rows.reduce((s, p) => s + p.gallonsTenths, 0) / 10;
  const avgPrice = totalGal ? totalCents / 100 / totalGal : 0;
  const mpgs = rows.filter((p) => p.mpgTenths != null).map((p) => (p.mpgTenths ?? 0) / 10);
  const avgMpg = mpgs.length ? mpgs.reduce((a, b) => a + b, 0) / mpgs.length : 0;
  const byState = Object.entries(
    rows.reduce<Record<string, { gallons: number; cents: number }>>((acc, p) => {
      acc[p.state] ??= { gallons: 0, cents: 0 };
      acc[p.state].gallons += p.gallonsTenths / 10;
      acc[p.state].cents += p.totalCents;
      return acc;
    }, {}),
  ).sort((a, b) => b[1].gallons - a[1].gallons);

  const remove = (p: Row) => {
    if (!window.confirm(`Delete the ${formatMoney(p.totalCents)} fuel receipt from ${p.location}?`)) return;
    start(async () => {
      const r = await deleteFuel(p.id);
      if (r.ok) toast.success(r.message);
      else toast.error(r.error);
    });
  };

  const exportCsv = () =>
    downloadCsv(
      `fuel-ifta-${todayInCompanyTz()}.csv`,
      ["Date", "Unit", "Driver", "Location", "State", "Gallons", "$/Gallon", "Total", "Odometer", "MPG", "Payment Card"],
      rows.map((p) => [fmtDay(p.date), p.truck.unitNumber, p.driver?.name ?? "", p.location, p.state, gal(p.gallonsTenths).toFixed(1), (p.pricePerGalMils / 1000).toFixed(3), (p.totalCents / 100).toFixed(2), p.odometer, p.mpgTenths != null ? (p.mpgTenths / 10).toFixed(1) : "", p.paymentCard ?? ""]),
    );

  return (
    <>
      <PageHeader
        title="Diesel Fuel & Mileage Telemetry"
        meta={["IFTA State Gallons Accounting", "MPG Efficiency & Cost Per Mile"]}
        actions={
          <>
            <Button variant="outline" className="h-11 gap-2 px-5 text-[15px]" onClick={exportCsv}>
              <Download className="size-4" /> Export CSV
            </Button>
            {canEdit && (
              <Button className="h-11 gap-2 px-5 text-[15px]" onClick={() => setLogging(true)}>
                <Plus className="size-4" /> + Log Fuel Receipt
              </Button>
            )}
          </>
        }
      />

      <div className="mb-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total Fuel Expenditure" value={formatMoney(totalCents)} sub={`${rows.length} transaction${rows.length === 1 ? "" : "s"}`} />
        <StatCard label="Total Gallons Pumped" value={`${totalGal.toFixed(1)} gal`} sub="Diesel #2 Ultra-Low Sulfur" />
        <StatCard label="Avg Price Per Gallon" value={`$${avgPrice.toFixed(3)}`} sub="Weighted by gallons purchased" />
        <StatCard label="Fleet Average Fuel Economy" value={`${avgMpg.toFixed(1)} MPG`} valueClass="text-emerald-600" sub="Miles since last fill ÷ gallons" />
      </div>

      <div className="mb-4 grid gap-3 md:grid-cols-[1fr_240px] lg:max-w-[940px]">
        <SearchInput placeholder="Search fuel station, state, or truck…" value={q} onChange={(e) => setQ(e.target.value)} />
        <FilterSelect value={unit} onChange={(e) => setUnit(e.target.value)}>
          <option value="">All Power Units</option>
          {trucks.map((t) => <option key={t.id} value={t.id}>Unit {t.unitNumber}</option>)}
        </FilterSelect>
      </div>

      <TableCard>
        <table className="w-full min-w-[1150px]">
          <thead>
            <tr>
              <Th>Date</Th><Th>Truck &amp; Driver</Th><Th>Location &amp; State</Th><Th className="text-right">Gallons</Th><Th className="text-right">$/Gallon</Th>
              <Th className="text-right">Total Cost</Th><Th className="text-right">Odometer</Th><Th className="text-right">Calculated MPG</Th><Th>Payment Card</Th>
              {canEdit && <Th />}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={10} className="border-t border-slate-100 py-12 text-center text-sm text-slate-400">No fuel receipts match.</td></tr>}
            {rows.map((p) => (
              <tr key={p.id} className="hover:bg-slate-50/60">
                <Td className="font-mono whitespace-nowrap text-slate-600">{fmtDay(p.date)}</Td>
                <Td>
                  <p className="font-mono font-bold text-slate-900">Unit {p.truck.unitNumber}</p>
                  <p className="text-xs text-slate-500">{p.driver?.name ?? "—"}</p>
                </Td>
                <Td className="max-w-[220px]">
                  <p className="text-slate-900">{p.location}</p>
                  <p className="font-mono text-xs text-emerald-700">{p.state} (IFTA RECORD)</p>
                </Td>
                <Td className="text-right font-mono font-semibold">{gal(p.gallonsTenths).toFixed(1)} gal</Td>
                <Td className="text-right font-mono text-slate-600">${(p.pricePerGalMils / 1000).toFixed(3)}</Td>
                <Td className="text-right font-mono font-bold">{formatMoney(p.totalCents)}</Td>
                <Td className="text-right font-mono text-slate-600">{formatNumber(p.odometer)} mi</Td>
                <Td className="text-right font-mono font-semibold text-emerald-600">{p.mpgTenths != null ? `${(p.mpgTenths / 10).toFixed(1)} MPG` : <span className="text-slate-400">First fill</span>}</Td>
                <Td className="font-mono text-sm text-slate-600">{p.paymentCard ?? "—"}</Td>
                {canEdit && (
                  <Td className="text-right">
                    <button disabled={pending} onClick={() => remove(p)} className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="Delete receipt"><Trash2 className="size-4" /></button>
                  </Td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>

      {byState.length > 0 && (
        <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-bold text-slate-900">IFTA Fuel Purchased by State</h2>
          <p className="text-sm text-slate-500">Gallons bought per jurisdiction for the quarterly IFTA return</p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full max-w-xl text-sm">
              <thead>
                <tr className="text-left text-xs font-bold tracking-wider text-slate-500 uppercase"><th className="py-2">State</th><th className="py-2 text-right">Gallons</th><th className="py-2 text-right">Cost</th></tr>
              </thead>
              <tbody>
                {byState.map(([st, v]) => (
                  <tr key={st} className="border-t border-slate-100 font-mono">
                    <td className="py-2 font-sans font-semibold">{st}</td>
                    <td className="py-2 text-right">{v.gallons.toFixed(1)}</td>
                    <td className="py-2 text-right">{formatMoney(v.cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {logging && <FuelForm trucks={trucks} drivers={drivers} onClose={() => setLogging(false)} />}
    </>
  );
}

function FuelForm({ trucks, drivers, onClose }: { trucks: TruckOpt[]; drivers: { id: string; name: string }[]; onClose: () => void }) {
  const first = trucks[0];
  const { values: v, set, bind, errors, pending, submit } = useForm<FuelInput>({
    date: todayInCompanyTz(), truckId: first?.id ?? "", driverId: first?.driver?.id ?? "", location: "", state: "TX",
    gallons: "", pricePerGallon: "", odometer: first ? String(first.odometer) : "", paymentCard: "EFS Fleet Card", recordExpense: true,
  });
  const total = (Number(v.gallons) || 0) * (Number(v.pricePerGallon) || 0);
  const pickTruck = (id: string) => {
    const t = trucks.find((x) => x.id === id);
    set("truckId", id);
    set("driverId", t?.driver?.id ?? "");
    if (t) set("odometer", String(t.odometer));
  };
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title="Log Fuel Receipt"
      description="IFTA fuel purchase · MPG is calculated from the previous fill-up"
      size="lg"
      footer={
        <>
          <Button variant="outline" className="h-10 px-5" onClick={onClose}>Cancel</Button>
          <Button className="h-10 px-5" disabled={pending} onClick={() => submit(logFuel, onClose)}>
            {pending && <Loader2 className="animate-spin" />} Save Fuel Receipt
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Date" required error={errors.date}><TextInput type="date" max={todayInCompanyTz()} {...bind("date")} /></Field>
          <Field label="Power Unit" required error={errors.truckId}>
            <NativeSelect value={v.truckId} onChange={(e) => pickTruck(e.target.value)}>
              {trucks.map((t) => <option key={t.id} value={t.id}>Unit {t.unitNumber} ({t.make})</option>)}
            </NativeSelect>
          </Field>
          <Field label="Driver">
            <NativeSelect {...bind("driverId")}>
              <option value="">—</option>
              {drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Station & City" required error={errors.location} className="sm:col-span-2"><TextInput {...bind("location")} placeholder="Love's Travel Stop #520, Sulphur Springs, TX" /></Field>
          <Field label="IFTA State" required error={errors.state}><TextInput maxLength={2} className="uppercase" {...bind("state")} /></Field>
          <Field label="Gallons" required error={errors.gallons}><TextInput inputMode="decimal" className="font-mono" {...bind("gallons")} placeholder="115.4" /></Field>
          <Field label="Price per Gallon ($)" required error={errors.pricePerGallon}><TextInput inputMode="decimal" className="font-mono" {...bind("pricePerGallon")} placeholder="3.699" /></Field>
          <Field label="Odometer (mi)" required error={errors.odometer}><TextInput inputMode="numeric" className="font-mono" {...bind("odometer")} /></Field>
          <Field label="Payment Card" className="sm:col-span-2"><TextInput {...bind("paymentCard")} /></Field>
          <div className="flex items-end">
            <p className="w-full rounded-lg bg-slate-50 px-3 py-2.5 text-right font-mono text-lg font-bold">{formatMoney(Math.round(total * 100))}</p>
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" className="size-4 accent-slate-900" checked={v.recordExpense} onChange={(e) => set("recordExpense", e.target.checked)} />
          Also record as a Fuel expense (counts toward operating expenses and the dashboard)
        </label>
      </div>
    </Modal>
  );
}
