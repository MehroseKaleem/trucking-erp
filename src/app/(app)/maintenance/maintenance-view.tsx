"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { TiresSection, type TireRow } from "./tires";
import { Download, Loader2, Pencil, Plus, Trash2, Wrench } from "lucide-react";
import { toast } from "sonner";
import type { MaintenanceRecord, TrailerStatus, TruckStatus } from "@prisma/client";
import { PageHeader, StatCard, TableCard, Td, Th } from "@/components/common/page-header";
import { Field, FilterSelect, NativeSelect, SearchInput, TextArea, TextInput } from "@/components/common/form";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import { useForm } from "@/components/common/use-form";
import { ExpiryText } from "@/components/common/status";
import { downloadCsv } from "@/components/loads/load-utils";
import { deleteMaintenance, saveMaintenance, type MaintenanceInput } from "@/app/actions/maintenance";
import { SERVICE_TYPES } from "@/lib/catalog";
import { complianceLabel, complianceTone } from "@/lib/compliance-format";
import { centsToDollarsInput, formatMoney, formatNumber } from "@/lib/money";
import { daysUntil, fmtDay, monthOf, toDateInput, todayInCompanyTz } from "@/lib/dates";
import type { ComplianceItem } from "@/lib/compliance";

type Row = MaintenanceRecord & { truck: { unitNumber: string } | null; trailer: { unitNumber: string } | null };
type TruckOpt = { id: string; unitNumber: string; make: string; model: string; odometer: number; status: TruckStatus };
type TrailerOpt = { id: string; unitNumber: string; type: string; status: TrailerStatus; reeferEngineHours: number | null };

const unitOf = (r: Row) => (r.truck ? `Unit ${r.truck.unitNumber}` : `Trailer ${r.trailer?.unitNumber ?? "—"}`);

export function MaintenanceView({
  records, trucks, trailers, upcoming, canEdit, tires,
}: { records: Row[]; trucks: TruckOpt[]; trailers: TrailerOpt[]; upcoming: ComplianceItem[]; canEdit: boolean; tires: TireRow[] }) {
  const [tab, setTab] = useState<"service" | "tires">("service");
  const sp = useSearchParams();
  const [q, setQ] = useState("");
  const [unit, setUnit] = useState("");
  const [type, setType] = useState("");
  const [form, setForm] = useState<{ key: number; id: string | null; values: MaintenanceInput } | null>(null);
  const [pending, start] = useTransition();

  const today = todayInCompanyTz();
  const spendMonth = records.filter((r) => toDateInput(r.date).slice(0, 7) === monthOf(new Date())).reduce((s, r) => s + r.costCents, 0);
  const spendYtd = records.filter((r) => toDateInput(r.date).slice(0, 4) === today.slice(0, 4)).reduce((s, r) => s + r.costCents, 0);
  const inShop = [...trucks.filter((t) => t.status === "MAINTENANCE").map((t) => `Unit ${t.unitNumber}`), ...trailers.filter((t) => t.status === "MAINTENANCE").map((t) => t.unitNumber)];
  const overdue = upcoming.filter((u) => (u.days ?? 0) < 0).length;
  const due30 = upcoming.filter((u) => u.days !== null && u.days >= 0 && u.days <= 30).length;

  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    return records.filter(
      (r) =>
        (!unit || r.truckId === unit || r.trailerId === unit) &&
        (!type || r.type === type) &&
        (!n || [unitOf(r), r.type, r.vendor, r.description].join(" ").toLowerCase().includes(n)),
    );
  }, [records, q, unit, type]);

  const open = (r?: Row) =>
    setForm({
      key: Date.now(),
      id: r?.id ?? null,
      values: r
        ? {
            assetType: r.truckId ? "TRUCK" : "TRAILER", assetId: (r.truckId ?? r.trailerId)!, date: toDateInput(r.date), type: r.type as MaintenanceInput["type"],
            vendor: r.vendor, description: r.description, odometer: r.odometer ? String(r.odometer) : "", cost: centsToDollarsInput(r.costCents),
            nextDueDate: toDateInput(r.nextDueDate), unitStatus: "KEEP", engineHours: r.engineHours != null ? String(r.engineHours) : "",
          }
        : {
            assetType: "TRUCK", assetId: trucks[0]?.id ?? "", date: today, type: "PM Service", vendor: "", description: "",
            odometer: trucks[0] ? String(trucks[0].odometer) : "", cost: "", nextDueDate: "", unitStatus: "KEEP", engineHours: "",
          },
    });

  useEffect(() => {
    const id = sp.get("open");
    const r = id ? records.find((x) => x.id === id) : null;
    if (r && canEdit) open(r);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sp]);

  const remove = (r: Row) => {
    if (!window.confirm(`Delete the ${r.type} record for ${unitOf(r)}?`)) return;
    start(async () => {
      const res = await deleteMaintenance(r.id);
      if (res.ok) toast.success(res.message);
      else toast.error(res.error);
    });
  };

  const exportCsv = () =>
    downloadCsv(
      `maintenance-${today}.csv`,
      ["Date", "Unit", "Service Type", "Vendor", "Work Performed", "Odometer", "Cost", "Next Due"],
      rows.map((r) => [fmtDay(r.date), unitOf(r), r.type, r.vendor, r.description, r.odometer ?? "", (r.costCents / 100).toFixed(2), r.nextDueDate ? fmtDay(r.nextDueDate) : ""]),
    );

  return (
    <>
      <PageHeader
        title="Maintenance & Repairs"
        meta={["PM Schedules & Repair History", `${records.length} Service Records`]}
        actions={
          <>
            <Button variant="outline" className="h-11 gap-2 px-5 text-[15px]" onClick={exportCsv}>
              <Download className="size-4" /> Export CSV
            </Button>
            {canEdit && (
              <Button className="h-11 gap-2 px-5 text-[15px]" onClick={() => open()}>
                <Plus className="size-4" /> + Log Service
              </Button>
            )}
          </>
        }
      />

      <div className="mb-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Repair Spend This Month" value={formatMoney(spendMonth)} sub="Parts, labor and PM" />
        <StatCard label="Repair Spend YTD" value={formatMoney(spendYtd)} sub={`${records.length} service records`} />
        <StatCard label="Units In Shop" value={inShop.length} valueClass={inShop.length ? "text-orange-600" : ""} sub={inShop.length ? inShop.join(", ") : "Whole fleet in service"} icon={<Wrench className="size-5" />} />
        <StatCard label="Due Within 30 Days" value={due30} valueClass={overdue ? "text-red-600" : due30 ? "text-orange-600" : ""} sub={overdue ? `${overdue} overdue` : "Nothing overdue"} />
      </div>

      <div className="mb-6 flex h-11 w-fit items-center rounded-lg border border-slate-200 bg-slate-100 p-1">
        {([["service", "Service & repairs"], ["tires", "Tire records"]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`h-full rounded-md px-4 text-sm ${tab === k ? "bg-white font-medium text-slate-900 shadow-sm" : "text-slate-600"}`}>{l}</button>
        ))}
      </div>
      {tab === "tires" ? <TiresSection tires={tires} trucks={trucks} canEdit={canEdit} /> : <>
      <section className="mb-6 rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="font-bold text-slate-900">Upcoming &amp; Overdue (next 60 days)</h2>
        <p className="text-sm text-slate-500">PM schedules, DOT annual inspections and registrations</p>
        {upcoming.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-400">Nothing due in the next 60 days.</p>
        ) : (
          <div className="mt-3 grid gap-x-8 md:grid-cols-2">
            {upcoming.map((u) => (
              <Link key={u.key} href={u.href} className="flex items-center justify-between gap-3 border-b border-slate-100 py-2.5 text-sm hover:bg-slate-50">
                <span>
                  <span className="font-mono font-semibold text-slate-900">{u.subject}</span> <span className="text-slate-600">· {u.item}</span>
                </span>
                <span className="text-right">
                  <span className="block font-mono text-xs text-slate-500">{u.dueDate ? fmtDay(u.dueDate) : ""}</span>
                  <ExpiryText tone={complianceTone(u.days)}>{complianceLabel(u.days)}</ExpiryText>
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <div className="mb-4 grid gap-3 md:grid-cols-[1fr_200px_200px]">
        <SearchInput placeholder="Search unit, vendor, work performed…" value={q} onChange={(e) => setQ(e.target.value)} />
        <FilterSelect value={unit} onChange={(e) => setUnit(e.target.value)}>
          <option value="">All Units</option>
          {trucks.map((t) => <option key={t.id} value={t.id}>Unit {t.unitNumber}</option>)}
          {trailers.map((t) => <option key={t.id} value={t.id}>Trailer {t.unitNumber}</option>)}
        </FilterSelect>
        <FilterSelect value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">All Service Types</option>
          {SERVICE_TYPES.map((t) => <option key={t}>{t}</option>)}
        </FilterSelect>
      </div>

      <TableCard>
        <table className="w-full min-w-[1100px]">
          <thead>
            <tr>
              <Th>Date</Th><Th>Unit</Th><Th>Service Type</Th><Th>Vendor</Th><Th>Work Performed</Th><Th className="text-right">Odometer</Th>
              <Th className="text-right">Cost</Th><Th>Next Due</Th>{canEdit && <Th className="text-right">Actions</Th>}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={9} className="border-t border-slate-100 py-12 text-center text-sm text-slate-400">No service records match.</td></tr>}
            {rows.map((r) => {
              const d = r.nextDueDate ? daysUntil(r.nextDueDate) : null;
              return (
                <tr key={r.id} className="hover:bg-slate-50/60">
                  <Td className="font-mono whitespace-nowrap text-slate-600">{fmtDay(r.date)}</Td>
                  <Td className="font-mono font-bold whitespace-nowrap text-slate-900">{unitOf(r)}</Td>
                  <Td className="text-slate-900">{r.type}</Td>
                  <Td className="max-w-[200px] text-slate-700">{r.vendor}</Td>
                  <Td className="max-w-[320px] text-slate-600">{r.description}</Td>
                  <Td className="text-right font-mono text-slate-600">{r.odometer ? `${formatNumber(r.odometer)} mi` : r.engineHours != null ? `${formatNumber(r.engineHours)} hrs` : "—"}</Td>
                  <Td className="text-right font-mono font-bold">{formatMoney(r.costCents)}</Td>
                  <Td>
                    {r.nextDueDate ? (
                      <>
                        <p className="font-mono text-sm">{fmtDay(r.nextDueDate)}</p>
                        <ExpiryText tone={complianceTone(d)}>{complianceLabel(d)}</ExpiryText>
                      </>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </Td>
                  {canEdit && (
                    <Td className="text-right whitespace-nowrap">
                      <button onClick={() => open(r)} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Edit record"><Pencil className="size-4" /></button>
                      <button disabled={pending} onClick={() => remove(r)} className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="Delete record"><Trash2 className="size-4" /></button>
                    </Td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableCard>

      </>}
      {form && <ServiceForm key={form.key} id={form.id} initial={form.values} trucks={trucks} trailers={trailers} onClose={() => setForm(null)} />}
    </>
  );
}

function ServiceForm({ id, initial, trucks, trailers, onClose }: { id: string | null; initial: MaintenanceInput; trucks: TruckOpt[]; trailers: TrailerOpt[]; onClose: () => void }) {
  const { values: v, set, bind, errors, pending, submit } = useForm(initial);
  const isTruck = v.assetType === "TRUCK";
  const pickAsset = (type: "TRUCK" | "TRAILER", assetId: string) => {
    set("assetType", type);
    set("assetId", assetId);
    const t = trucks.find((x) => x.id === assetId);
    if (t && !id) set("odometer", String(t.odometer));
  };
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={id ? "Edit Service Record" : "Log Maintenance / Repair"}
      description="PM service, inspections and repairs for power units and trailers"
      size="lg"
      footer={
        <>
          <Button variant="outline" className="h-10 px-5" onClick={onClose}>Cancel</Button>
          <Button className="h-10 px-5" disabled={pending} onClick={() => submit((x) => saveMaintenance(id, x), onClose)}>
            {pending && <Loader2 className="animate-spin" />} Save Service Record
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Unit" required error={errors.assetId}>
            <NativeSelect value={`${v.assetType}:${v.assetId}`} onChange={(e) => { const [t, aid] = e.target.value.split(":"); pickAsset(t as "TRUCK" | "TRAILER", aid); }}>
              <optgroup label="Power units">
                {trucks.map((t) => <option key={t.id} value={`TRUCK:${t.id}`}>Unit {t.unitNumber} — {t.make} {t.model}</option>)}
              </optgroup>
              <optgroup label="Trailers">
                {trailers.map((t) => <option key={t.id} value={`TRAILER:${t.id}`}>Trailer {t.unitNumber}</option>)}
              </optgroup>
            </NativeSelect>
          </Field>
          <Field label="Service Type" required>
            <NativeSelect {...bind("type")}>{SERVICE_TYPES.map((t) => <option key={t}>{t}</option>)}</NativeSelect>
          </Field>
          <Field label="Service Date" required error={errors.date}><TextInput type="date" max={todayInCompanyTz()} {...bind("date")} /></Field>
          <Field label="Vendor / Shop" required error={errors.vendor} className="sm:col-span-2"><TextInput {...bind("vendor")} placeholder="Freightliner of Fort Worth" /></Field>
          <Field label="Cost ($)" required error={errors.cost}><TextInput inputMode="decimal" className="font-mono" {...bind("cost")} /></Field>
        </div>
        <Field label="Work Performed" required error={errors.description}>
          <TextArea {...bind("description")} placeholder="PM-A: oil, filters, chassis lube, DOT walkaround" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          {isTruck ? (
            <Field label="Odometer (mi)" error={errors.odometer}>
              <TextInput inputMode="numeric" className="font-mono" {...bind("odometer")} />
            </Field>
          ) : (
            <Field label="Reefer engine hours" error={errors.engineHours} hint="Reefer service is by engine hours">
              <TextInput inputMode="numeric" className="font-mono" {...bind("engineHours")} />
            </Field>
          )}
          <Field label="Next Due Date" error={errors.nextDueDate} hint="Shows on the upcoming list"><TextInput type="date" {...bind("nextDueDate")} /></Field>
          <Field label="Unit Status" error={errors.unitStatus}>
            <NativeSelect {...bind("unitStatus")}>
              <option value="KEEP">No change</option>
              <option value="IN_SHOP">Put in shop (out of service)</option>
              <option value="BACK_IN_SERVICE">Back in service (available)</option>
            </NativeSelect>
          </Field>
        </div>
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">The cost is recorded in Expenses automatically (Repairs &amp; Maintenance), so the Dashboard and Reports match this page.</p>
      </div>
    </Modal>
  );
}
