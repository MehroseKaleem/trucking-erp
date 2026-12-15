"use server";

import bcrypt from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission, AuthError, createSession, getCurrentUser, sessionCutoffNow } from "@/lib/auth";
import { type ActionResult, fail, invalid, optText, reqText, revalidateAll } from "@/lib/action-utils";

const companySchema = z.object({
  name: reqText("Legal company name"),
  dotNumber: z.string().trim().regex(/^\d{5,8}$/, "USDOT # is 5–8 digits"),
  mcNumber: z.string().trim().optional().refine((v) => !v || /^\d{4,8}$/.test(v), "MC # is 4–8 digits").transform((v) => v || null),
  address: optText,
  phone: optText,
  email: z.string().trim().optional().refine((v) => !v || z.email().safeParse(v).success, "Invalid email").transform((v) => v || null),
  defaultPaymentTerms: z.coerce.number().int().min(0, "0–120 days").max(120, "0–120 days"),
  hosPlanningMph: z.coerce.number().int().min(35, "35–70 mph").max(70, "35–70 mph"),
  hosMaxHours: z.coerce.number().int().min(1, "1–14 hours").max(14, "1–14 hours"),
  hosEnabled: z.boolean(),
  expiredPaperPolicy: z.enum(["WARN", "BLOCK"]),
  reminderDays: z.string().trim().regex(/^\d{1,3}(\s*,\s*\d{1,3})*$/, "Numbers separated by commas, e.g. 60,30,14,7,0").transform((v) => v.replace(/\s/g, "")),
  driverPayLagDays: z.coerce.number().int().min(0, "0–30 days").max(30, "0–30 days"),
  dispatcherPayLagDays: z.coerce.number().int().min(0, "0–30 days").max(30, "0–30 days"),
  minPayPct: z.coerce.number().min(0).max(100),
  maxPayPct: z.coerce.number().min(0).max(100),
});
export type CompanyInput = z.input<typeof companySchema>;

export async function saveCompany(input: CompanyInput): Promise<ActionResult> {
  try {
    const user = await assertPermission("settings:manage");
    const parsed = companySchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const { minPayPct, maxPayPct, ...v } = { ...parsed.data, minPayBps: Math.round(parsed.data.minPayPct * 100), maxPayBps: Math.round(parsed.data.maxPayPct * 100) };
    if (minPayPct > maxPayPct) return { ok: false, error: "The lowest pay % must be below the highest.", fieldErrors: { minPayPct: "Too high" } };
    await db.$transaction(async (tx) => {
      const existing = await tx.company.findFirst();
      const row = existing ? await tx.company.update({ where: { id: existing.id }, data: v }) : await tx.company.create({ data: v });
      await audit(tx, {
        userId: user.id, action: "COMPANY_UPDATED", entityType: "Company", entityId: row.id, summary: "Company settings updated",
        details: existing ? { before: { hosEnabled: existing.hosEnabled, expiredPaperPolicy: existing.expiredPaperPolicy, hosPlanningMph: existing.hosPlanningMph, hosMaxHours: existing.hosMaxHours, dotNumber: existing.dotNumber } } : undefined,
      });
    });
    revalidateAll();
    return { ok: true, message: "Settings saved." };
  } catch (e) {
    return fail(e);
  }
}

const passwordSchema = z
  .object({
    current: z.string().min(1, "Enter your current password"),
    next: z.string().min(8, "At least 8 characters").max(128),
    confirm: z.string(),
  })
  .refine((v) => v.next === v.confirm, { path: ["confirm"], message: "Passwords don't match" });
export type PasswordInput = z.input<typeof passwordSchema>;

/** Any signed-in user can change their own password. */
export async function changeMyPassword(input: PasswordInput): Promise<ActionResult> {
  try {
    const me = await getCurrentUser();
    if (!me) throw new AuthError("You are signed out.");
    if (me.impersonatorId) return { ok: false, error: "Switch back to your own account to change a password." };
    const parsed = passwordSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const user = await db.user.findUniqueOrThrow({ where: { id: me.id } });
    if (!(await bcrypt.compare(parsed.data.current, user.passwordHash))) {
      return { ok: false, error: "Current password is incorrect.", fieldErrors: { current: "Incorrect password" } };
    }
    // Sign out other devices, then re-issue this session so the user stays signed in here.
    const updated = await db.user.update({ where: { id: me.id }, data: { passwordHash: await bcrypt.hash(parsed.data.next, 10), sessionsValidAfter: sessionCutoffNow() } });
    await createSession(updated);
    await audit(db, { userId: me.id, action: "PASSWORD_CHANGED", entityType: "User", entityId: me.id, summary: `${me.name} changed their password` });
    return { ok: true, message: "Password changed." };
  } catch (e) {
    return fail(e);
  }
}

// ───────────────────────────── Lists the office can change ─────────────────────────────

const listKinds = ["TRUCK_TYPE", "TRAILER_TYPE", "EQUIPMENT_TYPE", "TRUCK_EQUIPMENT", "PAY_TYPE", "EXPENSE_CATEGORY", "DQ_ITEM", "DOC_CATEGORY"] as const;

/** Add an item to a list (truck types, equipment, pay types, expense categories, DQ items, document categories …). */
export async function addListItem(kind: string, label: string): Promise<ActionResult> {
  try {
    const user = await assertPermission("settings:manage");
    const k = z.enum(listKinds).parse(kind);
    const name = z.string().trim().min(1, "Enter a name").max(80).parse(label);
    const { toCode } = await import("@/lib/list-kinds");
    // Document categories keep their readable name as the code.
    const code = k === "DOC_CATEGORY" ? name : toCode(name);
    const last = await db.listItem.findFirst({ where: { kind: k }, orderBy: { sortOrder: "desc" } });
    const existing = await db.listItem.findUnique({ where: { kind_code: { kind: k, code } } });
    if (existing) {
      if (existing.active) return { ok: false, error: `“${name}” is already on the list.` };
      await db.listItem.update({ where: { id: existing.id }, data: { active: true, label: name } });
    } else await db.listItem.create({ data: { kind: k, code, label: name, sortOrder: (last?.sortOrder ?? 0) + 1 } });
    await audit(db, { userId: user.id, action: "LIST_UPDATED", entityType: "ListItem", entityId: code, summary: `Added “${name}” to ${k}` });
    revalidateAll();
    return { ok: true, message: `“${name}” added.` };
  } catch (e) {
    return fail(e);
  }
}

/** Rename an item, or hide it from pick-lists (records that already use it keep it). */
export async function updateListItem(id: string, patch: { label?: string; active?: boolean; move?: -1 | 1 }): Promise<ActionResult> {
  try {
    const user = await assertPermission("settings:manage");
    const item = await db.listItem.findUniqueOrThrow({ where: { id } });
    if (patch.active === false && item.system && ["TRACTOR", "BOX_TRUCK", "STRAIGHT_TRUCK", "FUEL", "REPAIRS_MAINTENANCE", "LIFTGATE"].includes(item.code)) {
      return { ok: false, error: "This item is used by the app's rules. You can rename it, but not hide it." };
    }
    if (patch.move) {
      const sib = await db.listItem.findFirst({ where: { kind: item.kind, sortOrder: patch.move < 0 ? { lt: item.sortOrder } : { gt: item.sortOrder } }, orderBy: { sortOrder: patch.move < 0 ? "desc" : "asc" } });
      if (sib) await db.$transaction([db.listItem.update({ where: { id: item.id }, data: { sortOrder: sib.sortOrder } }), db.listItem.update({ where: { id: sib.id }, data: { sortOrder: item.sortOrder } })]);
    } else {
      const label = patch.label != null ? z.string().trim().min(1).max(80).parse(patch.label) : undefined;
      await db.listItem.update({ where: { id }, data: { ...(label ? { label } : {}), ...(patch.active != null ? { active: patch.active } : {}) } });
    }
    await audit(db, { userId: user.id, action: "LIST_UPDATED", entityType: "ListItem", entityId: id, summary: `${item.kind}: ${patch.label ? `renamed “${item.label}” to “${patch.label}”` : patch.active === false ? `hid “${item.label}”` : patch.active ? `showed “${item.label}”` : `moved “${item.label}”`}` });
    revalidateAll();
    return { ok: true, message: "List updated." };
  } catch (e) {
    return fail(e);
  }
}

const assignSchema = z.record(z.string(), z.array(z.string()));

/** Who gets each kind of expiration task (roles or specific people). */
export async function saveTaskAssignments(input: Record<string, string[]>): Promise<ActionResult> {
  try {
    const user = await assertPermission("settings:manage");
    const v = assignSchema.parse(input);
    const c = await db.company.findFirstOrThrow();
    await db.company.update({ where: { id: c.id }, data: { taskAssignments: v } });
    await audit(db, { userId: user.id, action: "SETTINGS_UPDATED", entityType: "Company", entityId: c.id, summary: "Task assignments changed", details: v });
    const { syncTasks } = await import("@/lib/tasks");
    await syncTasks({ sendReminders: false, force: true });
    revalidateAll();
    return { ok: true, message: "Task assignments saved." };
  } catch (e) {
    return fail(e);
  }
}
