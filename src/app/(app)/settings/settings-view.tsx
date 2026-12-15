"use client";

import Link from "next/link";
import { Database, Download, KeyRound, Loader2, ShieldAlert } from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { Field, TextInput } from "@/components/common/form";
import { Button } from "@/components/ui/button";
import { useForm } from "@/components/common/use-form";
import { saveCompany, type CompanyInput } from "@/app/actions/settings";
import { formatNumber } from "@/lib/money";

type Counts = { loads: number; drivers: number; trucks: number; invoices: number; settlements: number; audit: number; documents: number };

function Card({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6">
      <h2 className="text-lg font-bold text-slate-900">{title}</h2>
      {sub && <p className="mt-0.5 text-sm text-slate-500">{sub}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

export function SettingsView({
  company, timeZone, demoPersonas, impersonating, counts,
}: { company: CompanyInput; timeZone: string; demoPersonas: boolean; impersonating: boolean; counts: Counts }) {
  const { values: v, bind, errors, pending, submit } = useForm<CompanyInput>(company);
  const mph = Number(v.hosPlanningMph) || 55;
  const max = Number(v.hosMaxHours) || 11;

  return (
    <>
      <PageHeader title="Settings" meta={["Company Profile", "Dispatch Rules", "Data & Security"]} />

      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          <Card title="Company Profile" sub="Printed on invoices and settlement statements">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Legal Company Name" required error={errors.name} className="sm:col-span-2"><TextInput {...bind("name")} /></Field>
              <Field label="USDOT Number" required error={errors.dotNumber}><TextInput inputMode="numeric" className="font-mono" {...bind("dotNumber")} /></Field>
              <Field label="MC Number" error={errors.mcNumber}><TextInput inputMode="numeric" className="font-mono" {...bind("mcNumber")} /></Field>
              <Field label="Address" error={errors.address} className="sm:col-span-2"><TextInput {...bind("address")} /></Field>
              <Field label="Phone" error={errors.phone}><TextInput {...bind("phone")} /></Field>
              <Field label="Billing Email" error={errors.email}><TextInput type="email" {...bind("email")} /></Field>
              <Field label="Default Customer Payment Terms (days)" error={errors.defaultPaymentTerms} hint="Pre-filled when adding a broker or shipper">
                <TextInput inputMode="numeric" className="font-mono" {...bind("defaultPaymentTerms")} />
              </Field>
              <Field label="Time Zone" hint="Set by NEXT_PUBLIC_COMPANY_TZ on the server">
                <TextInput value={timeZone} disabled />
              </Field>
            </div>
          </Card>

          <Card title="Dispatch Rules" sub="Hours-of-service warning shown before confirming a dispatch">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Planning Speed (mph)" error={errors.hosPlanningMph}><TextInput inputMode="numeric" className="font-mono" {...bind("hosPlanningMph")} /></Field>
              <Field label="Max Driving Hours per Shift" error={errors.hosMaxHours}><TextInput inputMode="numeric" className="font-mono" {...bind("hosMaxHours")} /></Field>
            </div>
            <p className="mt-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
              Warn when a driver&apos;s hours left are below the smaller of <b>{max} hours</b> or <b>miles ÷ {mph}</b>. Example: a 500-mile load needs {Math.min(max, 500 / mph).toFixed(1)} hrs. This is a warning only and never blocks dispatch. Confirm these numbers against your company&apos;s HOS practice.
            </p>
          </Card>

          <div className="flex justify-end">
            <Button className="h-11 px-6" disabled={pending} onClick={() => submit(saveCompany)}>
              {pending && <Loader2 className="animate-spin" />} Save Settings
            </Button>
          </div>
        </div>

        <div className="space-y-6">
          <Card title="Data Backup" sub="Full export of every table as JSON">
            <ul className="mb-4 grid grid-cols-2 gap-2 text-sm text-slate-600">
              <li>Loads: <b className="font-mono">{formatNumber(counts.loads)}</b></li>
              <li>Drivers: <b className="font-mono">{formatNumber(counts.drivers)}</b></li>
              <li>Trucks: <b className="font-mono">{formatNumber(counts.trucks)}</b></li>
              <li>Invoices: <b className="font-mono">{formatNumber(counts.invoices)}</b></li>
              <li>Settlements: <b className="font-mono">{formatNumber(counts.settlements)}</b></li>
              <li>Documents: <b className="font-mono">{formatNumber(counts.documents)}</b></li>
              <li className="col-span-2">Audit log entries: <b className="font-mono">{formatNumber(counts.audit)}</b></li>
            </ul>
            {impersonating ? (
              <p className="text-sm text-orange-700">Switch back to your own Owner account to download a backup.</p>
            ) : (
              <a href="/api/backup" className="inline-flex h-10 items-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-700">
                <Download className="size-4" /> Download Backup Now
              </a>
            )}
            <p className="mt-4 flex gap-2 text-xs text-slate-500">
              <Database className="size-4 shrink-0" />
              <span>
                For automatic daily backups, schedule <code className="rounded bg-slate-100 px-1">npm run db:backup</code> (keeps 30 days). The file includes password hashes, so store it securely.
                Uploaded document files live in the <code className="rounded bg-slate-100 px-1">uploads</code> folder; back it up too.
              </span>
            </p>
          </Card>

          <Card title="Security">
            <div className="space-y-3 text-sm text-slate-700">
              <Link href="/users" className="flex items-center gap-2 font-medium text-slate-900 hover:underline"><ShieldAlert className="size-4" /> Manage users, roles and passwords →</Link>
              <Link href="/account" className="flex items-center gap-2 font-medium text-slate-900 hover:underline"><KeyRound className="size-4" /> Change my password →</Link>
              <p className={demoPersonas ? "rounded-lg bg-orange-50 p-3 text-orange-800" : "rounded-lg bg-emerald-50 p-3 text-emerald-800"}>
                Demo persona switching is <b>{demoPersonas ? "ON" : "OFF"}</b>.{" "}
                {demoPersonas ? "Owners can view the app as any user. Set ENABLE_DEMO_PERSONAS=\"false\" before going live." : "Users only ever see their own account."}
              </p>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
