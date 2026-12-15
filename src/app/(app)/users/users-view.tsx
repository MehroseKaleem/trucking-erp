"use client";

import { useState, useTransition } from "react";
import { KeyRound, Loader2, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import type { Role } from "@prisma/client";
import { PageHeader, TableCard, Td, Th } from "@/components/common/page-header";
import { Field, NativeSelect, TextInput } from "@/components/common/form";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import { useForm } from "@/components/common/use-form";
import { resetPassword, saveUser, type UserInput } from "@/app/actions/users";
import { ROLE_LABEL } from "@/lib/permissions";
import { fmtDateTime } from "@/lib/dates";
import { cn } from "@/lib/utils";

type UserRow = {
  id: string; name: string; email: string; role: Role; active: boolean; lastLoginAt: Date | null;
  driverId: string | null; dispatcherId: string | null; driver: { name: string } | null; dispatcher: { name: string } | null;
};
type Profile = { id: string; name: string; email: string | null; user: { id: string } | null };

const ROLE_INFO: Record<Role, string> = {
  OWNER: "Admin: every page and action, including users, settings and switching personas.",
  DISPATCHER: "Loads, dispatch board, driver availability, trucks & trailers (view), brokers, and their own commission. No pay or accounting.",
  ACCOUNTANT: "Dashboard, loads (view only), driver pay, invoices & AR, expenses, fuel and reports. No dispatching.",
  FLEET: "Trucks, trailers, maintenance, compliance documents and fuel only.",
  DRIVER: "In-cab portal only: their active trip, stop updates and their own earnings.",
};
const ROLE_BADGE: Record<Role, string> = {
  OWNER: "bg-slate-900 text-white",
  DISPATCHER: "bg-blue-50 text-blue-700 ring-1 ring-blue-600/20",
  ACCOUNTANT: "bg-purple-50 text-purple-700 ring-1 ring-purple-600/20",
  FLEET: "bg-orange-50 text-orange-700 ring-1 ring-orange-600/20",
  DRIVER: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20",
};

export function UsersView({ meId, users, drivers, dispatchers }: { meId: string; users: UserRow[]; drivers: Profile[]; dispatchers: Profile[] }) {
  const [form, setForm] = useState<{ key: number; id: string | null; values: UserInput } | null>(null);
  const [reset, setReset] = useState<UserRow | null>(null);

  const open = (u?: UserRow) =>
    setForm({
      key: Date.now(),
      id: u?.id ?? null,
      values: u
        ? { name: u.name, email: u.email, role: u.role, driverId: u.driverId ?? "", dispatcherId: u.dispatcherId ?? "", active: u.active, password: "" }
        : { name: "", email: "", role: "DISPATCHER", driverId: "", dispatcherId: "", active: true, password: "" },
    });

  return (
    <>
      <PageHeader
        title="Users & Roles"
        meta={[`${users.filter((u) => u.active).length} Active Users`, "Role-Based Access Control"]}
        actions={
          <Button className="h-11 gap-2 px-5 text-[15px]" onClick={() => open()}>
            <Plus className="size-4" /> + Add User
          </Button>
        }
      />

      <TableCard>
        <table className="w-full min-w-[900px]">
          <thead>
            <tr>
              <Th>Name</Th><Th>Email (sign-in)</Th><Th>Role</Th><Th>Linked Profile</Th><Th>Last Sign-in</Th><Th>Status</Th><Th className="text-right">Actions</Th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className={cn("hover:bg-slate-50/60", !u.active && "opacity-50")}>
                <Td className="font-semibold text-slate-900">{u.name}{u.id === meId && <span className="ml-2 text-xs font-normal text-slate-500">(you)</span>}</Td>
                <Td className="text-slate-700">{u.email}</Td>
                <Td><span className={cn("rounded-md px-2 py-0.5 text-xs font-semibold", ROLE_BADGE[u.role])}>{ROLE_LABEL[u.role]}</span></Td>
                <Td className="text-slate-600">{u.driver ? `Driver: ${u.driver.name}` : u.dispatcher ? `Dispatcher: ${u.dispatcher.name}` : "—"}</Td>
                <Td className="font-mono text-xs text-slate-600">{u.lastLoginAt ? fmtDateTime(u.lastLoginAt) : "Never"}</Td>
                <Td><span className={cn("text-sm font-semibold", u.active ? "text-emerald-600" : "text-slate-500")}>{u.active ? "Active" : "Deactivated"}</span></Td>
                <Td className="text-right">
                  <button onClick={() => setReset(u)} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label={`Reset password for ${u.name}`} title="Reset password">
                    <KeyRound className="size-4" />
                  </button>
                  <button onClick={() => open(u)} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label={`Edit ${u.name}`} title="Edit">
                    <Pencil className="size-4" />
                  </button>
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>

      <h2 className="mt-8 mb-3 text-sm font-bold tracking-wider text-slate-600 uppercase">What each role can do</h2>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {(Object.keys(ROLE_INFO) as Role[]).map((r) => (
          <div key={r} className="rounded-xl border border-slate-200 bg-white p-4">
            <span className={cn("rounded-md px-2 py-0.5 text-xs font-semibold", ROLE_BADGE[r])}>{ROLE_LABEL[r]}</span>
            <p className="mt-2 text-sm text-slate-600">{ROLE_INFO[r]}</p>
          </div>
        ))}
      </div>

      {form && <UserForm key={form.key} id={form.id} meId={meId} initial={form.values} drivers={drivers} dispatchers={dispatchers} onClose={() => setForm(null)} />}
      {reset && <ResetPassword user={reset} onClose={() => setReset(null)} />}
    </>
  );
}

function UserForm({
  id, meId, initial, drivers, dispatchers, onClose,
}: { id: string | null; meId: string; initial: UserInput; drivers: Profile[]; dispatchers: Profile[]; onClose: () => void }) {
  const { values: v, set, bind, errors, pending, submit } = useForm(initial);
  const self = id === meId;
  const free = (p: Profile) => !p.user || p.user.id === id;

  const pickProfile = (key: "driverId" | "dispatcherId", list: Profile[], pid: string) => {
    set(key, pid);
    const p = list.find((x) => x.id === pid);
    if (p && !id) {
      if (!v.name) set("name", p.name);
      if (!v.email && p.email) set("email", p.email);
    }
  };

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={id ? `Edit User — ${initial.name}` : "Add User"}
      description={id ? undefined : "Creates a sign-in account. Share the email and temporary password with the person."}
      size="md"
      footer={
        <>
          <Button variant="outline" className="h-10 px-5" onClick={onClose}>Cancel</Button>
          <Button className="h-10 px-5" disabled={pending} onClick={() => submit((x) => saveUser(id, x), onClose)}>
            {pending && <Loader2 className="animate-spin" />} {id ? "Save User" : "Create User"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Role" required hint={ROLE_INFO[v.role]}>
          <NativeSelect {...bind("role")} disabled={self}>
            {(Object.keys(ROLE_LABEL) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}{r === "OWNER" ? " / Admin" : ""}</option>)}
          </NativeSelect>
        </Field>
        {v.role === "DRIVER" && (
          <Field label="Driver Profile" required error={errors.driverId} hint="Add the driver on the Drivers page first.">
            <NativeSelect value={v.driverId ?? ""} onChange={(e) => pickProfile("driverId", drivers, e.target.value)}>
              <option value="">Select driver…</option>
              {drivers.filter(free).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </NativeSelect>
          </Field>
        )}
        {v.role === "DISPATCHER" && (
          <Field label="Dispatcher Profile" hint="Links commissions to this login. Optional.">
            <NativeSelect value={v.dispatcherId ?? ""} onChange={(e) => pickProfile("dispatcherId", dispatchers, e.target.value)}>
              <option value="">None</option>
              {dispatchers.filter(free).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </NativeSelect>
          </Field>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full Name" required error={errors.name}><TextInput {...bind("name")} /></Field>
          <Field label="Email (sign-in)" required error={errors.email}><TextInput type="email" {...bind("email")} /></Field>
        </div>
        {!id && (
          <Field label="Temporary Password" required error={errors.password} hint="At least 8 characters.">
            <TextInput type="text" autoComplete="new-password" className="font-mono" {...bind("password")} />
          </Field>
        )}
        {id && (
          <Field label="Status">
            <NativeSelect value={v.active ? "1" : "0"} onChange={(e) => set("active", e.target.value === "1")} disabled={self}>
              <option value="1">Active</option>
              <option value="0">Deactivated (cannot sign in)</option>
            </NativeSelect>
          </Field>
        )}
      </div>
    </Modal>
  );
}

function ResetPassword({ user, onClose }: { user: UserRow; onClose: () => void }) {
  const [pw, setPw] = useState("");
  const [pending, start] = useTransition();
  const go = () =>
    start(async () => {
      const res = await resetPassword(user.id, pw);
      if (res.ok) {
        toast.success(res.message);
        onClose();
      } else toast.error(res.error);
    });
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Reset Password — ${user.name}`}
      size="md"
      footer={
        <>
          <Button variant="outline" className="h-10 px-5" onClick={onClose}>Cancel</Button>
          <Button className="h-10 px-5" disabled={pending || pw.length < 8} onClick={go}>
            {pending && <Loader2 className="animate-spin" />} Set Password
          </Button>
        </>
      }
    >
      <Field label="New Password" hint="At least 8 characters. Share it with the user securely.">
        <TextInput type="text" autoComplete="new-password" className="font-mono" value={pw} onChange={(e) => setPw(e.target.value)} />
      </Field>
    </Modal>
  );
}
