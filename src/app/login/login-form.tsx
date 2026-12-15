"use client";

import { useActionState, useRef } from "react";
import { Loader2 } from "lucide-react";
import { login, type LoginState } from "@/app/actions/auth";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

const DEMO_ACCOUNTS = [
  { label: "Owner / Admin", email: "marcus@premiertransportgroup.com" },
  { label: "Dispatcher", email: "sarah.j@premiertransportgroup.com" },
  { label: "Accountant", email: "linda@premiertransportgroup.com" },
  { label: "Fleet Manager", email: "ray@premiertransportgroup.com" },
  { label: "Driver", email: "dave.driver@premiertransportgroup.com" },
];

export function LoginForm({ next, demo, companyName }: { next: string; demo: boolean; companyName: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {});
  const emailRef = useRef<HTMLInputElement>(null);
  const pwRef = useRef<HTMLInputElement>(null);

  return (
    <div data-tilt="4" className="rounded-2xl border border-line bg-panel/75 p-6 shadow-2xl shadow-black/60 backdrop-blur-xl sm:p-8">
      <h2 className="text-lg font-semibold text-slate-900">Sign in to your account</h2>
      <p className="mt-1 text-sm text-slate-500">{companyName}</p>
      <form action={action} className="mt-6 space-y-4">
        <input type="hidden" name="next" value={next} />
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <Input ref={emailRef} id="email" name="email" type="email" autoComplete="email" required className="h-10" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="password">Password</Label>
          <Input ref={pwRef} id="password" name="password" type="password" autoComplete="current-password" required className="h-10" />
        </div>
        {state.error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
        <Button type="submit" disabled={pending} className="h-10 w-full">
          {pending && <Loader2 className="animate-spin" />} Sign in
        </Button>
      </form>

      {demo && (
        <div className="mt-6 border-t pt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Demo accounts · password Password123!</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {DEMO_ACCOUNTS.map((a) => (
              <button
                key={a.email}
                type="button"
                onClick={() => {
                  if (emailRef.current) emailRef.current.value = a.email;
                  if (pwRef.current) pwRef.current.value = "Password123!";
                }}
                className="rounded-md border border-slate-200 px-2.5 py-1.5 text-left text-xs hover:bg-slate-50"
              >
                <span className="block font-medium text-slate-800">{a.label}</span>
                <span className="block truncate text-slate-500">{a.email}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
