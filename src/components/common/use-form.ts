"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

type Result = { ok: true; message?: string } | { ok: false; error: string; fieldErrors?: Record<string, string> };

/** Form state + submit wiring for a server action that returns ActionResult. */
export function useForm<T extends object>(initial: T) {
  const [values, setValues] = useState<T>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();

  const set = <K extends keyof T>(k: K, v: T[K]) => setValues((p) => ({ ...p, [k]: v }));

  /** Bind a text/select input: value + onChange + aria-invalid. */
  const bind = <K extends keyof T>(k: K) => ({
    value: String(values[k] ?? ""),
    onChange: (e: { target: { value: string } }) => set(k, e.target.value as T[K]),
    "aria-invalid": Boolean(errors[k as string]) || undefined,
  });

  const submit = (action: (v: T) => Promise<Result>, onSuccess?: () => void) =>
    start(async () => {
      const res = await action(values);
      if (res.ok) {
        setErrors({});
        toast.success(res.message);
        onSuccess?.();
      } else {
        setErrors(res.fieldErrors ?? {});
        toast.error(res.error);
      }
    });

  return { values, set, bind, errors, pending, submit };
}
