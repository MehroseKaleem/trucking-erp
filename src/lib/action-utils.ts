import "server-only";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AuthError } from "./auth";
import { WorkflowError } from "./load-workflow";
import { dollarsToCents } from "./money";

export type ActionResult<T = undefined> =
  | { ok: true; data?: T; message?: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

/** Thrown for business-rule violations that should be shown to the user as-is. */
export class RuleError extends Error {}

export function fail(e: unknown): { ok: false; error: string } {
  if (e instanceof AuthError || e instanceof WorkflowError || e instanceof RuleError) return { ok: false, error: e.message };
  const code = (e as { code?: string; meta?: { target?: string[] } }).code;
  if (code === "P2002") {
    const target = (e as { meta?: { target?: string[] } }).meta?.target?.join(", ") ?? "value";
    return { ok: false, error: `That ${target} is already in use.` };
  }
  console.error(e);
  return { ok: false, error: "Something went wrong. Please try again." };
}

export function invalid(err: z.ZodError): { ok: false; error: string; fieldErrors: Record<string, string> } {
  const out: Record<string, string> = {};
  for (const issue of err.issues) {
    const key = issue.path.join(".");
    if (!out[key]) out[key] = issue.message;
  }
  return { ok: false, error: "Please fix the highlighted fields.", fieldErrors: out };
}

export function revalidateAll() {
  revalidatePath("/", "layout");
}

// ── Shared field schemas ──
export const optText = z.string().trim().max(500, "Too long (max 500 characters)").optional().transform((v) => v || null);
export const reqText = (label: string) => z.string().trim().min(1, `${label} is required`).max(200, `${label} is too long`);
export const dateStr = (label: string) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, `${label} is required`);
export const optDateStr = z
  .string()
  .optional()
  .refine((v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), "Invalid date")
  .transform((v) => v || null);
export const money = (label: string, { allowZero = false } = {}) =>
  z
    .string()
    .trim()
    .refine((v) => {
      const c = dollarsToCents(v || "");
      return Number.isFinite(c) && (allowZero ? c >= 0 : c > 0);
    }, `${label} must be a ${allowZero ? "non-negative" : "positive"} amount`);
/** Percentage string ("4.5") → must be > 0 and ≤ 100. */
export const percent = (label: string) =>
  z
    .string()
    .trim()
    .refine((v) => {
      const n = Number(v);
      return Number.isFinite(n) && n > 0 && n <= 100;
    }, `${label} must be between 0 and 100`);

export const pctToBps = (v: string) => Math.round(Number(v) * 100);
