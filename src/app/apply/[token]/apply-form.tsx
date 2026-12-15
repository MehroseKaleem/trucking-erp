"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { signHiringForm, submitApplication } from "@/app/actions/hiring";

type Form = { id: string; name: string; fields: { key: string; label: string; type: string }[] };
const input = "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2";

export function ApplyForm({ token, forms }: { token: string; forms: Form[] }) {
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [appId, setAppId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [signed, setSigned] = useState<Set<string>>(new Set());

  const send = (fd: FormData) =>
    start(async () => {
      fd.set("token", token);
      const r = await submitApplication(fd);
      if (r.ok) { setAppId(r.data!.id); setMsg(r.message ?? null); } else { setErrors(r.fieldErrors ?? {}); setMsg(r.error); }
    });

  if (appId) {
    return (
      <div className="mt-6 space-y-6">
        <p className="rounded-lg bg-emerald-50 p-4 text-emerald-900">{msg}</p>
        {forms.length > 0 && <p className="font-semibold">Please fill in and sign these hiring papers:</p>}
        {forms.map((f) => <SignForm key={f.id} form={f} done={signed.has(f.id)} onSign={(values, name) => start(async () => { const r = await signHiringForm({ token, applicationId: appId, formId: f.id, values, signatureName: name }); setMsg(r.ok ? r.message ?? "" : r.error); if (r.ok) setSigned((s) => new Set(s).add(f.id)); })} pending={pending} />)}
      </div>
    );
  }

  const F = ({ name, label, type = "text", required }: { name: string; label: string; type?: string; required?: boolean }) => (
    <label className="block text-sm font-medium">{label}{required && " *"}<input name={name} type={type} className={input} />{errors[name] && <span className="text-xs text-red-600">{errors[name]}</span>}</label>
  );
  return (
    <form action={send} className="mt-6 space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <F name="name" label="Full legal name" required />
        <F name="phone" label="Phone" required />
        <F name="email" label="Email" type="email" />
        <F name="address" label="Address" />
        <F name="cdlNumber" label="CDL number" required />
        <F name="cdlState" label="CDL state (2 letters)" required />
        <F name="cdlExpiry" label="CDL expiration" type="date" required />
        <F name="medicalExpiry" label="Medical card expiration" type="date" />
        <F name="yearsExperience" label="Years of driving experience" />
      </div>
      <label className="block text-sm font-medium">Previous employers (last 3 years)<textarea name="employers" className={input} rows={3} /></label>
      <label className="block text-sm font-medium">Accidents or violations (last 3 years)<textarea name="accidents" className={input} rows={2} /></label>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="text-sm font-medium">CDL photo<input type="file" name="cdlFile" accept="image/*,application/pdf" capture="environment" className="mt-1 block w-full text-sm" /></label>
        <label className="text-sm font-medium">Medical card<input type="file" name="medicalFile" accept="image/*,application/pdf" capture="environment" className="mt-1 block w-full text-sm" /></label>
        <label className="text-sm font-medium">Other paper<input type="file" name="otherFile" accept="image/*,application/pdf" className="mt-1 block w-full text-sm" /></label>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="consent" /> The information above is true and complete.</label>
      {errors.consent && <p className="text-xs text-red-600">{errors.consent}</p>}
      <F name="signature" label="Type your full name to sign" required />
      {msg && <p className="text-sm text-red-600">{msg}</p>}
      <button disabled={pending} className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 font-semibold text-white">{pending && <Loader2 className="size-4 animate-spin" />} Send application</button>
    </form>
  );
}

function SignForm({ form, done, onSign, pending }: { form: Form; done: boolean; onSign: (v: Record<string, string>, name: string) => void; pending: boolean }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [name, setName] = useState("");
  if (done) return <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm">✓ {form.name} signed</p>;
  return (
    <div className="rounded-xl border border-slate-200 p-4">
      <p className="mb-2 font-semibold">{form.name}</p>
      {form.fields.filter((f) => f.type === "text" || f.type === "date").map((f) => (
        <label key={f.key} className="mb-2 block text-sm">{f.label}<input type={f.type === "date" ? "date" : "text"} className={input} value={values[f.key] ?? ""} onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))} /></label>
      ))}
      <label className="block text-sm">Type your full name to sign<input className={`${input} font-serif italic`} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <button disabled={pending || name.trim().length < 2} onClick={() => onSign(values, name)} className="mt-3 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white">Sign</button>
    </div>
  );
}
