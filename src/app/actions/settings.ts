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
});
export type CompanyInput = z.input<typeof companySchema>;

export async function saveCompany(input: CompanyInput): Promise<ActionResult> {
  try {
    const user = await assertPermission("settings:manage");
    const parsed = companySchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    await db.$transaction(async (tx) => {
      const existing = await tx.company.findFirst();
      const row = existing ? await tx.company.update({ where: { id: existing.id }, data: v }) : await tx.company.create({ data: v });
      await audit(tx, {
        userId: user.id, action: "COMPANY_UPDATED", entityType: "Company", entityId: row.id, summary: "Company settings updated",
        details: existing ? { before: { hosPlanningMph: existing.hosPlanningMph, hosMaxHours: existing.hosMaxHours, dotNumber: existing.dotNumber } } : undefined,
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
