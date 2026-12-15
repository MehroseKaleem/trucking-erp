"use client";

import { Loader2 } from "lucide-react";
import { Field, TextInput } from "@/components/common/form";
import { Button } from "@/components/ui/button";
import { useForm } from "@/components/common/use-form";
import { changeMyPassword, type PasswordInput } from "@/app/actions/settings";

export function PasswordForm({ impersonating }: { impersonating: boolean }) {
  const { bind, errors, pending, submit, set } = useForm<PasswordInput>({ current: "", next: "", confirm: "" });
  if (impersonating) return <p className="mt-4 text-sm text-orange-700">You are viewing as another user. Switch back to your own account to change a password.</p>;
  return (
    <form
      className="mt-5 space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit(changeMyPassword, () => {
          set("current", "");
          set("next", "");
          set("confirm", "");
        });
      }}
    >
      <Field label="Current Password" required error={errors.current}><TextInput type="password" autoComplete="current-password" {...bind("current")} /></Field>
      <Field label="New Password" required error={errors.next}><TextInput type="password" autoComplete="new-password" {...bind("next")} /></Field>
      <Field label="Confirm New Password" required error={errors.confirm}><TextInput type="password" autoComplete="new-password" {...bind("confirm")} /></Field>
      <Button type="submit" className="h-10 px-5" disabled={pending}>{pending && <Loader2 className="animate-spin" />} Change Password</Button>
    </form>
  );
}
