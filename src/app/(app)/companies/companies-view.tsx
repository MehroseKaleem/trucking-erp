"use client";

import { useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { PageHeader, TableCard, Td, Th } from "@/components/common/page-header";
import { Field, TextInput } from "@/components/common/form";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import { useForm } from "@/components/common/use-form";
import { createCompany, type CompanyCreateInput } from "@/app/actions/companies";
import { fmtDate } from "@/lib/dates";

type Row = { id: string; name: string; dotNumber: string; mcNumber: string | null; createdAt: string; mine: boolean; users: number; loads: number; trucks: number };

export function CompaniesView({ companies }: { companies: Row[] }) {
  const [adding, setAdding] = useState(false);
  return (
    <>
      <PageHeader title="Companies" meta={["More than one company can use the app", "Each company's data is kept apart", "People sign in to their own company only"]} actions={<Button className="h-11 gap-2" onClick={() => setAdding(true)}><Plus className="size-4" /> Add company</Button>} />
      <TableCard>
        <table className="w-full min-w-[700px]">
          <thead><tr><Th>Company</Th><Th>USDOT / MC</Th><Th className="text-right">Users</Th><Th className="text-right">Trucks</Th><Th className="text-right">Loads</Th><Th>Added</Th></tr></thead>
          <tbody>
            {companies.map((c) => (
              <tr key={c.id}>
                <Td className="font-semibold">{c.name}{c.mine && <span className="ml-2 text-xs font-normal text-slate-500">(yours)</span>}</Td>
                <Td className="font-mono text-sm">{c.dotNumber}{c.mcNumber ? ` / ${c.mcNumber}` : ""}</Td>
                <Td className="text-right font-mono">{c.users}</Td><Td className="text-right font-mono">{c.trucks}</Td><Td className="text-right font-mono">{c.loads}</Td>
                <Td className="text-sm">{fmtDate(c.createdAt)}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>
      {adding && <AddCompany onClose={() => setAdding(false)} />}
    </>
  );
}

function AddCompany({ onClose }: { onClose: () => void }) {
  const { bind, errors, pending, submit } = useForm<CompanyCreateInput>({ name: "", dotNumber: "", mcNumber: "", ownerName: "", ownerEmail: "", ownerPassword: "" });
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="Add a company" description="It starts empty with the standard lists. Its Owner can then add users, trucks and drivers." size="md"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={pending} onClick={() => submit(createCompany, onClose)}>{pending && <Loader2 className="animate-spin" />} Add company</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Company name" error={errors.name} className="sm:col-span-2"><TextInput {...bind("name")} /></Field>
        <Field label="USDOT #" error={errors.dotNumber}><TextInput {...bind("dotNumber")} /></Field>
        <Field label="MC #" error={errors.mcNumber}><TextInput {...bind("mcNumber")} /></Field>
        <Field label="Owner's name" error={errors.ownerName}><TextInput {...bind("ownerName")} /></Field>
        <Field label="Owner's sign-in email" error={errors.ownerEmail}><TextInput {...bind("ownerEmail")} /></Field>
        <Field label="First password" error={errors.ownerPassword} hint="They change it after signing in"><TextInput type="password" {...bind("ownerPassword")} /></Field>
      </div>
    </Modal>
  );
}
