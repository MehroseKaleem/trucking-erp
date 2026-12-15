"use client";

import { useMemo, useState } from "react";
import { Loader2, Pencil, Plus } from "lucide-react";
import type { Customer } from "@prisma/client";
import { PageHeader, TableCard, Td, Th } from "@/components/common/page-header";
import { Field, NativeSelect, SearchInput, TextInput } from "@/components/common/form";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import { useForm } from "@/components/common/use-form";
import { saveCustomer, type CustomerInput } from "@/app/actions/customers";
import { formatBps, formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

type Row = Customer & { revenueCents: number; loadCount: number; balanceCents: number };

export function CustomersView({ customers, canEdit, defaultTerms = 30 }: { customers: Row[]; canEdit: boolean; defaultTerms?: number }) {
  const [q, setQ] = useState("");
  const [form, setForm] = useState<{ key: number; id: string | null; values: CustomerInput } | null>(null);

  const filtered = useMemo(() => {
    const n = q.trim().toLowerCase();
    return customers.filter((c) => !n || [c.name, c.mcNumber, c.dotNumber, c.contactName, c.city, c.state].filter(Boolean).join(" ").toLowerCase().includes(n));
  }, [customers, q]);

  const open = (c?: Row) =>
    setForm({
      key: Date.now(),
      id: c?.id ?? null,
      values: c
        ? {
            name: c.name, shortName: c.shortName ?? "", type: c.type, mcNumber: c.mcNumber ?? "", dotNumber: c.dotNumber ?? "",
            city: c.city ?? "", state: c.state ?? "", contactName: c.contactName ?? "", contactPhone: c.contactPhone ?? "",
            contactEmail: c.contactEmail ?? "", paymentTermsDays: String(c.paymentTermsDays),
            quickPay: c.quickPayBps != null ? String(c.quickPayBps / 100) : "", creditRating: c.creditRating,
            creditLimit: (c.creditLimitCents / 100).toFixed(2), priorRevenue: (c.priorRevenueCents / 100).toFixed(2), active: c.active,
          }
        : {
            name: "", shortName: "", type: "BROKER", mcNumber: "", dotNumber: "", city: "", state: "", contactName: "", contactPhone: "",
            contactEmail: "", paymentTermsDays: String(defaultTerms), quickPay: "", creditRating: "A", creditLimit: "25000", priorRevenue: "0", active: true,
          },
    });

  return (
    <>
      <PageHeader
        title="Freight Brokers & Direct Shippers"
        meta={[`${customers.filter((c) => c.active).length} Approved Customer Accounts`, "Credit Limits & Payment Terms"]}
        actions={
          canEdit && (
            <Button className="h-11 gap-2 px-5 text-[15px]" onClick={() => open()}>
              <Plus className="size-4" /> + Add Broker / Shipper
            </Button>
          )
        }
      />
      <SearchInput className="mb-5 lg:max-w-[680px]" placeholder="Search broker by company name, MC #, contact…" value={q} onChange={(e) => setQ(e.target.value)} />

      <TableCard>
        <table className="w-full min-w-[1150px]">
          <thead>
            <tr>
              <Th>Broker / Shipper</Th><Th>MC &amp; DOT Info</Th><Th>Contact Person</Th><Th>Payment Terms</Th>
              <Th>Credit Score &amp; Limit</Th><Th className="text-right">Total Revenue</Th><Th className="text-right">Current Balance Due</Th>
              <Th className="text-right">Actions</Th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr><td colSpan={8} className="border-t border-slate-100 py-12 text-center text-sm text-slate-400">No customers match your search.</td></tr>
            )}
            {filtered.map((c) => {
              const overLimit = c.creditLimitCents > 0 && c.balanceCents > c.creditLimitCents;
              return (
                <tr key={c.id} className={cn("hover:bg-slate-50/60", !c.active && "opacity-50")}>
                  <Td>
                    <p className="font-bold text-slate-900">{c.name}</p>
                    <p className="text-xs text-slate-500">
                      {[c.city, c.state].filter(Boolean).join(", ") || "—"} · {c.type === "BROKER" ? "Broker" : "Shipper"}
                      {!c.active && " · Inactive"}
                    </p>
                  </Td>
                  <Td>
                    <p className="font-mono text-slate-900">MC #{c.mcNumber ?? "—"}</p>
                    {c.dotNumber && <p className="font-mono text-xs text-slate-400">DOT #{c.dotNumber}</p>}
                  </Td>
                  <Td>
                    <p className="text-slate-900">{c.contactName ?? "—"}</p>
                    <p className="text-xs text-slate-500">{c.contactPhone ?? ""}</p>
                  </Td>
                  <Td>
                    <p className="text-slate-900">Net {c.paymentTermsDays} Days</p>
                    <p className="text-xs text-slate-500">{c.quickPayBps != null ? `QuickPay: ${formatBps(c.quickPayBps)}` : "No QuickPay"}</p>
                  </Td>
                  <Td>
                    <p className="font-mono text-slate-900">Rating {c.creditRating} · {formatMoney(c.creditLimitCents)} limit</p>
                    {overLimit && <p className="text-xs font-semibold text-red-600">Over credit limit</p>}
                  </Td>
                  <Td className="text-right">
                    <p className="font-mono font-bold text-slate-900">{formatMoney(c.revenueCents)}</p>
                    {c.priorRevenueCents > 0 && <p className="text-xs text-slate-400">+ {formatMoney(c.priorRevenueCents)} before this system (not in total)</p>}
                    <p className="text-xs text-slate-500">{c.loadCount} {c.loadCount === 1 ? "load" : "loads"} in system</p>
                  </Td>
                  <Td className="text-right font-mono font-bold text-slate-900">{formatMoney(c.balanceCents)}</Td>
                  <Td className="text-right">
                    {canEdit && (
                      <button onClick={() => open(c)} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label={`Edit ${c.name}`}>
                        <Pencil className="size-4" />
                      </button>
                    )}
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableCard>

      {form && <CustomerForm key={form.key} id={form.id} initial={form.values} onClose={() => setForm(null)} />}
    </>
  );
}

function CustomerForm({ id, initial, onClose }: { id: string | null; initial: CustomerInput; onClose: () => void }) {
  const { values: v, set, bind, errors, pending, submit } = useForm(initial);
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={id ? `Edit — ${initial.name}` : "Add Broker / Shipper"}
      description="Customer account, credit limit and payment terms"
      size="lg"
      footer={
        <>
          <Button variant="outline" className="h-10 px-5" onClick={onClose}>Cancel</Button>
          <Button className="h-10 px-5" disabled={pending} onClick={() => submit((x) => saveCustomer(id, x), onClose)}>
            {pending && <Loader2 className="animate-spin" />} Save Customer
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Company Name" required error={errors.name} className="sm:col-span-2"><TextInput {...bind("name")} /></Field>
          <Field label="Type">
            <NativeSelect {...bind("type")}>
              <option value="BROKER">Freight Broker</option>
              <option value="SHIPPER">Direct Shipper</option>
            </NativeSelect>
          </Field>
          <Field label="Short Name" hint="Shown on board cards" error={errors.shortName}><TextInput {...bind("shortName")} placeholder="C.H." /></Field>
          <Field label="MC #" error={errors.mcNumber}><TextInput inputMode="numeric" className="font-mono" {...bind("mcNumber")} /></Field>
          <Field label="DOT #" error={errors.dotNumber}><TextInput inputMode="numeric" className="font-mono" {...bind("dotNumber")} /></Field>
          <Field label="City" error={errors.city}><TextInput {...bind("city")} /></Field>
          <Field label="State" error={errors.state}><TextInput maxLength={2} className="uppercase" {...bind("state")} /></Field>
        </div>
        <div className="grid gap-4 border-t border-slate-200 pt-5 sm:grid-cols-3">
          <Field label="Contact Person" error={errors.contactName}><TextInput {...bind("contactName")} /></Field>
          <Field label="Contact Phone" error={errors.contactPhone}><TextInput {...bind("contactPhone")} /></Field>
          <Field label="Contact Email" error={errors.contactEmail}><TextInput type="email" {...bind("contactEmail")} /></Field>
        </div>
        <div className="grid gap-4 border-t border-slate-200 pt-5 sm:grid-cols-4">
          <Field label="Payment Terms (days)" error={errors.paymentTermsDays}><TextInput inputMode="numeric" className="font-mono" {...bind("paymentTermsDays")} /></Field>
          <Field label="QuickPay Fee (%)" error={errors.quickPay}><TextInput inputMode="decimal" className="font-mono" {...bind("quickPay")} placeholder="2" /></Field>
          <Field label="Credit Rating">
            <NativeSelect {...bind("creditRating")}>
              {["A+", "A", "B+", "B", "C", "D"].map((r) => <option key={r}>{r}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Credit Limit ($)" error={errors.creditLimit}><TextInput inputMode="decimal" className="font-mono" {...bind("creditLimit")} /></Field>
        </div>
        <Field label="Revenue Before This System ($)" error={errors.priorRevenue} hint="Shown for reference only. Total Revenue is calculated from the loads." className="sm:w-1/2">
          <TextInput inputMode="decimal" className="font-mono" {...bind("priorRevenue")} />
        </Field>
        {id && (
          <Field label="Status" className="sm:w-1/3">
            <NativeSelect value={v.active ? "1" : "0"} onChange={(e) => set("active", e.target.value === "1")}>
              <option value="1">Active</option>
              <option value="0">Inactive (hidden from new loads)</option>
            </NativeSelect>
          </Field>
        )}
      </div>
    </Modal>
  );
}
