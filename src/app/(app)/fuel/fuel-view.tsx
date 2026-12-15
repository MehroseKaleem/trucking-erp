"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useSearchParams } from "next/navigation";
import { Download, FileUp, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { Expense, FuelImport, FuelPurchase } from "@prisma/client";
import { PageHeader, StatCard, TableCard, Td, Th } from "@/components/common/page-header";
import { Field, FilterSelect, NativeSelect, SearchInput, TextInput } from "@/components/common/form";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import { useForm } from "@/components/common/use-form";
import { downloadCsv } from "@/components/loads/load-utils";
import { deleteFuel, linkExpenseToFuel, saveFuel, type FuelInput } from "@/app/actions/costs";
import { importFuelRows, previewFuelFile, type PreviewRow } from "@/app/actions/fuel-import";
import { centsToDollarsInput, formatMoney, formatNumber } from "@/lib/money";
import { fmtDay, fmtDateTime, toDateInput, todayInCompanyTz } from "@/lib/dates";
import { cn } from "@/lib/utils";

type Row = FuelPurchase & { truck: { unitNumber: string } | null; trailer: { unitNumber: string } | null; driver: { name: string } | null };
type ExpRow = Expense & { truck: { unitNumber: string } | null; trailer: { unitNumber: string } | null };
type TruckOpt = { id: string; unitNumber: string; odometer: number; make: string; driver: { id: string } | null };
type TrailerOpt = { id: string; unitNumber: string; type: string };
type Pair = { id: string; truckAId: string; truckBId: string; truckA: { unitNumber: string }; truckB: { unitNumber: string } };

const KIND_LABEL = { FUEL: "Fuel", NON_FUEL: "Non-fuel", REEFER: "Reefer fuel" } as const;
const gal = (tenths: number | null) => (tenths ?? 0) / 10;

/** One line in the fuel log: a receipt, or a fuel expense typed in Expenses (no gallons yet). */
type LogLine = { id: string; kind: keyof typeof KIND_LABEL; date: Date; unit: string; truckId: string | null; trailerId: string | null; driver: string | null; location: string; state: string | null; gallonsTenths: number | null; ppg: number | null; totalCents: number; odometer: number | null; mpgTenths: number | null; card: string | null; receipt: Row | null; expense: ExpRow | null };

export function FuelView({
  purchases, expenseOnly, trucks, trailers, drivers, pairs, imports, canEdit,
}: { purchases: Row[]; expenseOnly: ExpRow[]; trucks: TruckOpt[]; trailers: TrailerOpt[]; drivers: { id: string; name: string }[]; pairs: Pair[]; imports: FuelImport[]; canEdit: boolean }) {
  const [q, setQ] = useState("");
  const [unit, setUnit] = useState("");
  const [kind, setKind] = useState("");
  const [form, setForm] = useState<{ key: number; id: string | null; values: FuelInput; expenseId?: string } | null>(null);
  const [importing, setImporting] = useState(false);
  const [pending, start] = useTransition();
  const sp = useSearchParams();

  const lines: LogLine[] = useMemo(() => [
    ...purchases.map((p) => ({
      id: p.id, kind: p.kind as LogLine["kind"], date: p.date, unit: p.truck ? `Unit ${p.truck.unitNumber}` : p.trailer?.unitNumber ?? "—", truckId: p.truckId, trailerId: p.trailerId,
      driver: p.driver?.name ?? null, location: p.description && p.kind === "NON_FUEL" ? `${p.location} — ${p.description}` : p.location, state: p.state, gallonsTenths: p.gallonsTenths, ppg: p.pricePerGalMils,
      totalCents: p.totalCents, odometer: p.odometer, mpgTenths: p.mpgTenths, card: p.cardLast4 ? `${p.paymentCard ?? "Card"} ••${p.cardLast4}` : p.paymentCard, receipt: p, expense: null,
    })),
    ...expenseOnly.map((e) => ({
      id: e.id, kind: (e.category === "NON_FUEL" ? "NON_FUEL" : e.category === "REEFER_FUEL" ? "REEFER" : "FUEL") as LogLine["kind"], date: e.date,
      unit: e.truck ? `Unit ${e.truck.unitNumber}` : e.trailer?.unitNumber ?? "Company", truckId: e.truckId, trailerId: e.trailerId, driver: null, location: `${e.payee} — ${e.description}`,
      state: null, gallonsTenths: null, ppg: null, totalCents: e.amountCents, odometer: null, mpgTenths: null, card: e.method, receipt: null, expense: e,
    })),
  ].sort((a, b) => b.date.getTime() - a.date.getTime()), [purchases, expenseOnly]);

  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    return lines.filter((p) => (!unit || p.truckId === unit || p.trailerId === unit) && (!kind || p.kind === kind) && (!n || [p.location, p.state, p.unit, p.driver, p.card].filter(Boolean).join(" ").toLowerCase().includes(n)));
  }, [lines, q, unit, kind]);

  const sum = (f: (l: LogLine) => boolean) => rows.filter(f).reduce((s, p) => s + p.totalCents, 0);
  const fuelCents = sum((l) => l.kind === "FUEL");
  const nonFuelCents = sum((l) => l.kind === "NON_FUEL");
  const reeferCents = sum((l) => l.kind === "REEFER");
  const road = rows.filter((p) => p.kind === "FUEL" && p.gallonsTenths);
  const totalGal = road.reduce((s, p) => s + gal(p.gallonsTenths), 0);
  const avgPrice = totalGal ? road.reduce((s, p) => s + p.totalCents, 0) / 100 / totalGal : 0;
  const mpgs = road.filter((p) => p.mpgTenths != null).map((p) => (p.mpgTenths ?? 0) / 10);
  const avgMpg = mpgs.length ? mpgs.reduce((a, b) => a + b, 0) / mpgs.length : 0;
  // IFTA counts road fuel only — reefer fuel is not road fuel.
  const byState = Object.entries(
    road.reduce<Record<string, { gallons: number; cents: number }>>((acc, p) => {
      const st = p.state ?? "—";
      acc[st] ??= { gallons: 0, cents: 0 };
      acc[st].gallons += gal(p.gallonsTenths);
      acc[st].cents += p.totalCents;
      return acc;
    }, {}),
  ).sort((a, b) => b[1].gallons - a[1].gallons);

  // Totals by truck pair first, then each truck; trucks not in a pair under "Other trucks".
  const unitTotals = (truckId: string) => ({ fuel: lines.filter((l) => l.truckId === truckId && l.kind === "FUEL").reduce((s, l) => s + l.totalCents, 0), other: lines.filter((l) => l.truckId === truckId && l.kind === "NON_FUEL").reduce((s, l) => s + l.totalCents, 0) });
  const paired = new Set(pairs.flatMap((p) => [p.truckAId, p.truckBId]));
  const pairRows = [
    ...pairs.map((p) => ({ name: `#${p.truckA.unitNumber} / #${p.truckB.unitNumber}`, units: [{ name: `#${p.truckA.unitNumber}`, ...unitTotals(p.truckAId) }, { name: `#${p.truckB.unitNumber}`, ...unitTotals(p.truckBId) }] })),
    { name: "Other trucks", units: trucks.filter((t) => !paired.has(t.id)).map((t) => ({ name: `#${t.unitNumber}`, ...unitTotals(t.id) })).filter((u) => u.fuel || u.other) },
  ].filter((g) => g.units.length);
  const reeferByTrailer = trailers.map((t) => ({ name: t.unitNumber, cents: lines.filter((l) => l.trailerId === t.id && l.kind === "REEFER").reduce((s, l) => s + l.totalCents, 0), gallons: lines.filter((l) => l.trailerId === t.id && l.kind === "REEFER").reduce((s, l) => s + gal(l.gallonsTenths), 0) })).filter((t) => t.cents);

  const blank = (): FuelInput => {
    const first = trucks[0];
    return {
      date: todayInCompanyTz(), kind: "FUEL", truckId: first?.id ?? "", trailerId: "", driverId: first?.driver?.id ?? "", location: "", state: "TX", description: "",
      gallons: "", pricePerGallon: "", total: "", odometer: first ? String(first.odometer) : "", paymentCard: "EFS Fleet Card", cardLast4: "",
    };
  };
  const toForm = (p: Row): FuelInput => ({
    date: toDateInput(p.date), kind: p.kind as "FUEL", truckId: p.truckId ?? "", trailerId: p.trailerId ?? "", driverId: p.driverId ?? "", location: p.location, state: p.state ?? "",
    description: p.description ?? "", gallons: p.gallonsTenths != null ? String(p.gallonsTenths / 10) : "", pricePerGallon: p.pricePerGalMils != null ? String(p.pricePerGalMils / 1000) : "",
    total: centsToDollarsInput(p.totalCents), odometer: p.odometer != null ? String(p.odometer) : "", paymentCard: p.paymentCard ?? "", cardLast4: p.cardLast4 ?? "",
  });

  useEffect(() => {
    const id = sp.get("open");
    const p = id ? purchases.find((x) => x.id === id) : null;
    if (p && canEdit) setForm({ key: Date.now(), id: p.id, values: toForm(p) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sp]);

  const remove = (p: Row) => {
    if (!window.confirm(`Delete the ${formatMoney(p.totalCents)} receipt from ${p.location}? Its expense is deleted too.`)) return;
    start(async () => {
      const r = await deleteFuel(p.id);
      if (r.ok) toast.success(r.message);
      else toast.error(r.error);
    });
  };

  const exportCsv = () =>
    downloadCsv(
      `fuel-ifta-${todayInCompanyTz()}.csv`,
      ["Date", "Kind", "Unit", "Driver", "Location", "State", "Gallons", "$/Gallon", "Total", "Odometer", "MPG", "Card"],
      rows.map((p) => [fmtDay(p.date), KIND_LABEL[p.kind], p.unit, p.driver ?? "", p.location, p.state ?? "", p.gallonsTenths != null ? gal(p.gallonsTenths).toFixed(1) : "", p.ppg != null ? (p.ppg / 1000).toFixed(3) : "", (p.totalCents / 100).toFixed(2), p.odometer ?? "", p.mpgTenths != null ? (p.mpgTenths / 10).toFixed(1) : "", p.card ?? ""]),
    );

  return (
    <>
      <PageHeader
        title="Fuel & Mileage"
        meta={["Every receipt is also an expense", "IFTA State Gallons (road fuel only)", "Fuel and non-fuel kept separate"]}
        actions={
          <>
            <Button variant="outline" className="h-11 gap-2 px-5 text-[15px]" onClick={exportCsv}><Download className="size-4" /> Export CSV</Button>
            {canEdit && <Button variant="outline" className="h-11 gap-2 px-5 text-[15px]" onClick={() => setImporting(true)}><FileUp className="size-4" /> Import fuel card file</Button>}
            {canEdit && (
              <Button className="h-11 gap-2 px-5 text-[15px]" onClick={() => setForm({ key: Date.now(), id: null, values: blank() })}>
                <Plus className="size-4" /> + Log Fuel Receipt
              </Button>
            )}
          </>
        }
      />

      <div className="mb-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Fuel (road)" value={formatMoney(fuelCents)} sub={`${totalGal.toFixed(1)} gal · avg $${avgPrice.toFixed(3)}/gal`} />
        <StatCard label="Non-fuel (DEF, oil, store)" value={formatMoney(nonFuelCents)} sub="Kept as a separate total" />
        <StatCard label="Reefer fuel (on trailers)" value={formatMoney(reeferCents)} sub="Not in truck MPG or IFTA" />
        <StatCard label="Fleet Average Fuel Economy" value={`${avgMpg.toFixed(1)} MPG`} valueClass="text-emerald-600" sub="Miles since last fill ÷ gallons" />
      </div>

      <div className="mb-4 grid gap-3 md:grid-cols-[1fr_200px_200px] lg:max-w-[1040px]">
        <SearchInput placeholder="Search station, state, unit or card…" value={q} onChange={(e) => setQ(e.target.value)} />
        <FilterSelect value={unit} onChange={(e) => setUnit(e.target.value)}>
          <option value="">All units</option>
          {trucks.map((t) => <option key={t.id} value={t.id}>Unit {t.unitNumber}</option>)}
          {trailers.map((t) => <option key={t.id} value={t.id}>Trailer {t.unitNumber}</option>)}
        </FilterSelect>
        <FilterSelect value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">Fuel, non-fuel & reefer</option>
          {Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </FilterSelect>
      </div>

      <TableCard>
        <table className="w-full min-w-[1200px]">
          <thead>
            <tr>
              <Th>Date</Th><Th>Unit &amp; Driver</Th><Th>Location &amp; State</Th><Th className="text-right">Gallons</Th><Th className="text-right">$/Gallon</Th>
              <Th className="text-right">Total</Th><Th className="text-right">Odometer</Th><Th className="text-right">MPG</Th><Th>Card</Th>
              {canEdit && <Th />}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={10} className="border-t border-slate-100 py-12 text-center text-sm text-slate-400">No fuel purchases match.</td></tr>}
            {rows.map((p) => (
              <tr key={p.id} className={cn("hover:bg-slate-50/60", p.expense && "bg-amber-50/40")}>
                <Td className="font-mono whitespace-nowrap text-slate-600">{fmtDay(p.date)}</Td>
                <Td>
                  <p className="font-mono font-bold text-slate-900">{p.unit}</p>
                  <p className="text-xs text-slate-500">{KIND_LABEL[p.kind]}{p.driver ? ` · ${p.driver}` : ""}</p>
                </Td>
                <Td className="max-w-[260px]">
                  <p className="text-slate-900">{p.location}</p>
                  {p.kind === "FUEL" && p.state && <p className="font-mono text-xs text-emerald-700">{p.state} (IFTA RECORD)</p>}
                  {p.expense && <p className="text-xs text-amber-700">Typed in Expenses — no gallons yet</p>}
                </Td>
                <Td className="text-right font-mono font-semibold">{p.gallonsTenths != null ? `${gal(p.gallonsTenths).toFixed(1)} gal` : "—"}</Td>
                <Td className="text-right font-mono text-slate-600">{p.ppg != null ? `$${(p.ppg / 1000).toFixed(3)}` : "—"}</Td>
                <Td className="text-right font-mono font-bold">{formatMoney(p.totalCents)}</Td>
                <Td className="text-right font-mono text-slate-600">{p.odometer != null ? `${formatNumber(p.odometer)} mi` : "—"}</Td>
                <Td className="text-right font-mono font-semibold text-emerald-600">{p.mpgTenths != null ? `${(p.mpgTenths / 10).toFixed(1)} MPG` : <span className="text-slate-400">—</span>}</Td>
                <Td className="font-mono text-sm text-slate-600">{p.card ?? "—"}</Td>
                {canEdit && (
                  <Td className="text-right whitespace-nowrap">
                    {p.receipt && (
                      <>
                        <button onClick={() => setForm({ key: Date.now(), id: p.receipt!.id, values: toForm(p.receipt!) })} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Edit receipt"><Pencil className="size-4" /></button>
                        <button disabled={pending} onClick={() => remove(p.receipt!)} className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="Delete receipt"><Trash2 className="size-4" /></button>
                      </>
                    )}
                    {p.expense && (
                      <button
                        onClick={() => setForm({ key: Date.now(), id: null, expenseId: p.expense!.id, values: { ...blank(), date: toDateInput(p.date), truckId: p.truckId ?? "", trailerId: p.trailerId ?? "", kind: p.kind, location: p.expense!.payee, total: centsToDollarsInput(p.totalCents) } })}
                        className="rounded-md bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-200"
                      >
                        Add receipt details
                      </button>
                    )}
                  </Td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-bold text-slate-900">Fuel by truck pair</h2>
          <p className="text-sm text-slate-500">Pairs first, then each truck. Set pairs on the Trucks page.</p>
          <table className="mt-3 w-full text-sm">
            <thead><tr className="text-left text-xs font-bold tracking-wider text-slate-500 uppercase"><th className="py-2">Pair / truck</th><th className="py-2 text-right">Fuel</th><th className="py-2 text-right">Other expenses</th><th className="py-2 text-right">Pair total</th></tr></thead>
            <tbody>
              {pairRows.map((g) => (
                <PairBlock key={g.name} name={g.name} units={g.units} />
              ))}
            </tbody>
          </table>
        </section>
        <div className="space-y-6">
          {byState.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="font-bold text-slate-900">IFTA Fuel Purchased by State</h2>
              <p className="text-sm text-slate-500">Road fuel only (reefer fuel is left out)</p>
              <table className="mt-3 w-full text-sm">
                <thead><tr className="text-left text-xs font-bold tracking-wider text-slate-500 uppercase"><th className="py-2">State</th><th className="py-2 text-right">Gallons</th><th className="py-2 text-right">Cost</th></tr></thead>
                <tbody>
                  {byState.map(([st, v]) => (
                    <tr key={st} className="border-t border-slate-100 font-mono"><td className="py-2 font-sans font-semibold">{st}</td><td className="py-2 text-right">{v.gallons.toFixed(1)}</td><td className="py-2 text-right">{formatMoney(v.cents)}</td></tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
          {reeferByTrailer.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="font-bold text-slate-900">Reefer fuel by trailer</h2>
              <table className="mt-3 w-full text-sm">
                <tbody>{reeferByTrailer.map((t) => <tr key={t.name} className="border-t border-slate-100 font-mono"><td className="py-2 font-sans font-semibold">{t.name}</td><td className="py-2 text-right">{t.gallons.toFixed(1)} gal</td><td className="py-2 text-right">{formatMoney(t.cents)}</td></tr>)}</tbody>
              </table>
            </section>
          )}
          {imports.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="font-bold text-slate-900">Fuel card files imported</h2>
              <ul className="mt-2 divide-y divide-slate-100 text-sm">
                {imports.map((i) => <li key={i.id} className="py-2"><b>{i.fileName}</b> · {i.source} · {i.savedCount} saved, {i.skippedCount} skipped · {formatMoney(i.totalCents)} <span className="text-xs text-slate-400">{fmtDateTime(i.createdAt)}</span></li>)}
              </ul>
            </section>
          )}
        </div>
      </div>

      {form && <FuelForm key={form.key} id={form.id} expenseId={form.expenseId} initial={form.values} trucks={trucks} trailers={trailers} drivers={drivers} onClose={() => setForm(null)} />}
      {importing && <ImportDialog trucks={trucks} trailers={trailers} onClose={() => setImporting(false)} />}
    </>
  );
}

function PairBlock({ name, units }: { name: string; units: { name: string; fuel: number; other: number }[] }) {
  const fuel = units.reduce((s, u) => s + u.fuel, 0);
  const other = units.reduce((s, u) => s + u.other, 0);
  return (
    <>
      {units.map((u) => (
        <tr key={u.name} className="border-t border-slate-100 font-mono text-slate-600"><td className="py-1.5 pl-3 font-sans">{u.name}</td><td className="py-1.5 text-right">{formatMoney(u.fuel)}</td><td className="py-1.5 text-right">{formatMoney(u.other)}</td><td /></tr>
      ))}
      <tr className="border-t border-slate-200 font-mono font-bold"><td className="py-2 font-sans">{name}</td><td className="py-2 text-right">{formatMoney(fuel)}</td><td className="py-2 text-right">{formatMoney(other)}</td><td className="py-2 text-right">{formatMoney(fuel + other)}</td></tr>
    </>
  );
}

function FuelForm({ id, expenseId, initial, trucks, trailers, drivers, onClose }: { id: string | null; expenseId?: string; initial: FuelInput; trucks: TruckOpt[]; trailers: TrailerOpt[]; drivers: { id: string; name: string }[]; onClose: () => void }) {
  const { values: v, set, bind, errors, pending, submit } = useForm<FuelInput>(initial);
  const total = v.kind === "NON_FUEL" ? Number(v.total) || 0 : (Number(v.gallons) || 0) * (Number(v.pricePerGallon) || 0);
  const pickTruck = (tid: string) => {
    const t = trucks.find((x) => x.id === tid);
    set("truckId", tid);
    set("driverId", t?.driver?.id ?? "");
    if (t && !id) set("odometer", String(t.odometer));
  };
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={id ? "Edit Fuel Receipt" : expenseId ? "Add receipt details to this fuel expense" : "Log Fuel Receipt"}
      description="Saved as a fuel expense too · MPG is calculated from the previous fill-up"
      size="lg"
      footer={
        <>
          <Button variant="outline" className="h-10 px-5" onClick={onClose}>Cancel</Button>
          <Button className="h-10 px-5" disabled={pending} onClick={() => submit((x) => (expenseId ? linkExpenseToFuel(expenseId, x) : saveFuel(id, x)), onClose)}>
            {pending && <Loader2 className="animate-spin" />} Save
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="What was bought" required>
          <NativeSelect {...bind("kind")}>
            <option value="FUEL">Diesel (truck road fuel)</option>
            <option value="NON_FUEL">Non-fuel (DEF, oil, store)</option>
            <option value="REEFER">Reefer fuel (on the trailer)</option>
          </NativeSelect>
        </Field>
        <Field label="Date" required error={errors.date}><TextInput type="date" max={todayInCompanyTz()} {...bind("date")} /></Field>
        {v.kind === "REEFER" ? (
          <Field label="Reefer trailer" required error={errors.trailerId}>
            <NativeSelect {...bind("trailerId")}>
              <option value="">Select…</option>
              {trailers.filter((t) => t.type === "REEFER").map((t) => <option key={t.id} value={t.id}>{t.unitNumber}</option>)}
            </NativeSelect>
          </Field>
        ) : (
          <Field label="Power Unit" required error={errors.truckId}>
            <NativeSelect value={v.truckId ?? ""} onChange={(e) => pickTruck(e.target.value)}>
              {trucks.map((t) => <option key={t.id} value={t.id}>Unit {t.unitNumber} ({t.make})</option>)}
            </NativeSelect>
          </Field>
        )}
        <Field label="Driver">
          <NativeSelect {...bind("driverId")}>
            <option value="">—</option>
            {drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Station & City" required error={errors.location} className="sm:col-span-2"><TextInput {...bind("location")} placeholder="Love's Travel Stop #520, Sulphur Springs, TX" /></Field>
        {v.kind === "NON_FUEL" ? (
          <>
            <Field label="What it was" error={errors.description} className="sm:col-span-2"><TextInput {...bind("description")} placeholder="DEF 2.5 gal, oil, store items" /></Field>
            <Field label="Amount ($)" required error={errors.total}><TextInput inputMode="decimal" className="font-mono" {...bind("total")} /></Field>
          </>
        ) : (
          <>
            <Field label="Gallons" required error={errors.gallons}><TextInput inputMode="decimal" className="font-mono" {...bind("gallons")} placeholder="115.4" /></Field>
            <Field label="Price per Gallon ($)" required error={errors.pricePerGallon}><TextInput inputMode="decimal" className="font-mono" {...bind("pricePerGallon")} placeholder="3.699" /></Field>
            {v.kind === "FUEL" && (
              <>
                <Field label="IFTA State" required error={errors.state}><TextInput maxLength={2} className="uppercase" {...bind("state")} /></Field>
                <Field label="Odometer (mi)" required error={errors.odometer}><TextInput inputMode="numeric" className="font-mono" {...bind("odometer")} /></Field>
              </>
            )}
          </>
        )}
        <Field label="Payment card"><TextInput {...bind("paymentCard")} placeholder="EFS Fleet Card" /></Field>
        <Field label="Card last 4" error={errors.cardLast4}><TextInput inputMode="numeric" maxLength={4} className="font-mono" {...bind("cardLast4")} /></Field>
        <div className="flex items-end">
          <p className="w-full rounded-lg bg-slate-50 px-3 py-2.5 text-right font-mono text-lg font-bold">{formatMoney(Math.round(total * 100))}</p>
        </div>
      </div>
    </Modal>
  );
}

function ImportDialog({ trucks, trailers, onClose }: { trucks: TruckOpt[]; trailers: TrailerOpt[]; onClose: () => void }) {
  const [source, setSource] = useState("Mudflap");
  const [preview, setPreview] = useState<{ rows: PreviewRow[]; problems: string[]; fileName: string; alreadyImported: string | null } | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [pending, start] = useTransition();

  const read = (f: File) =>
    start(async () => {
      setFile(f);
      const file = f;
      const fd = new FormData();
      fd.set("file", file);
      const r = await previewFuelFile(fd);
      if (r.ok && r.data) setPreview(r.data);
      else toast.error(r.ok ? "Nothing read." : r.error);
    });
  const setRow = (i: number, patch: Partial<PreviewRow>) => setPreview((p) => (p ? { ...p, rows: p.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) } : p));
  const save = () =>
    start(async () => {
      if (!preview) return;
      const fd = new FormData();
      fd.set("fileName", preview.fileName);
      fd.set("source", source);
      fd.set("rows", JSON.stringify(preview.rows));
      if (file) fd.set("file", file);
      const r = await importFuelRows(fd);
      if (r.ok) { toast.success(r.message); onClose(); } else toast.error(r.error);
    });
  const dupCount = preview?.rows.filter((r) => r.duplicate).length ?? 0;

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title="Import fuel card file"
      description="CSV export or PDF statement (Mudflap, EFS, Comdata…). Purchases already saved are skipped."
      size="xl"
      footer={
        <>
          <Button variant="outline" className="h-10 px-5" onClick={onClose}>Cancel</Button>
          <Button className="h-10 px-5" disabled={pending || !preview?.rows.length} onClick={save}>{pending && <Loader2 className="animate-spin" />} Save {preview ? preview.rows.length - dupCount : 0} purchases</Button>
        </>
      }
    >
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="Card company" className="w-48">
          <NativeSelect value={source} onChange={(e) => setSource(e.target.value)}>{["Mudflap", "EFS", "Comdata", "WEX", "TCS", "Other"].map((s) => <option key={s}>{s}</option>)}</NativeSelect>
        </Field>
        <Field label="File (CSV or PDF)"><input type="file" accept=".csv,text/csv,application/pdf" onChange={(e) => e.target.files?.[0] && read(e.target.files[0])} className="text-sm" /></Field>
        {pending && <Loader2 className="mb-2 size-5 animate-spin text-slate-500" />}
      </div>
      {preview?.alreadyImported && <p className="mb-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">{preview.alreadyImported} Saving again will skip every line.</p>}
      {preview?.problems.map((p) => <p key={p} className="text-xs text-orange-700">{p}</p>)}
      {preview && (
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[900px] text-sm">
            <thead><tr className="bg-slate-50 text-left text-xs font-bold text-slate-600 uppercase"><th className="p-2">Date</th><th className="p-2">Unit</th><th className="p-2">Location</th><th className="p-2">Kind</th><th className="p-2 text-right">Gallons</th><th className="p-2 text-right">Total</th><th className="p-2">Card</th><th className="p-2" /></tr></thead>
            <tbody>
              {preview.rows.map((r, i) => (
                <tr key={i} className={cn("border-t border-slate-100", r.duplicate && "bg-slate-50 text-slate-400")}>
                  <td className="p-2 font-mono">{r.date}</td>
                  <td className="p-2">
                    {r.kind === "REEFER" ? (
                      <select className="rounded border border-slate-200 px-1 py-1" value={r.trailerId ?? ""} onChange={(e) => setRow(i, { trailerId: e.target.value || null })}>
                        <option value="">Trailer?</option>{trailers.map((t) => <option key={t.id} value={t.id}>{t.unitNumber}</option>)}
                      </select>
                    ) : (
                      <select className={cn("rounded border px-1 py-1", r.truckId ? "border-slate-200" : "border-red-400")} value={r.truckId ?? ""} onChange={(e) => setRow(i, { truckId: e.target.value || null })}>
                        <option value="">{r.unit ? `“${r.unit}”?` : "Truck?"}</option>{trucks.map((t) => <option key={t.id} value={t.id}>#{t.unitNumber}</option>)}
                      </select>
                    )}
                  </td>
                  <td className="max-w-[220px] truncate p-2">{r.location}{r.state ? `, ${r.state}` : ""}</td>
                  <td className="p-2">
                    <select className="rounded border border-slate-200 px-1 py-1" value={r.kind} onChange={(e) => setRow(i, { kind: e.target.value as PreviewRow["kind"] })}>
                      {Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select>
                  </td>
                  <td className="p-2 text-right font-mono">{r.gallons?.toFixed(1) ?? "—"}</td>
                  <td className="p-2 text-right font-mono">{formatMoney(r.totalCents)}</td>
                  <td className="p-2 font-mono">{r.cardLast4 ? `••${r.cardLast4}` : "—"}</td>
                  <td className="p-2 text-xs">{r.duplicate ? "Already saved — skip" : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {preview && <p className="mt-2 text-sm text-slate-600">{preview.rows.length} lines read · {dupCount} already saved will be skipped.</p>}
    </Modal>
  );
}
