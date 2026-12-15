"use server";

import bcrypt from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission, sessionCutoffNow } from "@/lib/auth";
import { type ActionResult, RuleError, fail, invalid, reqText, revalidateAll } from "@/lib/action-utils";

const password = z.string().min(8, "At least 8 characters").max(128);

const userSchema = z
  .object({
    name: reqText("Name"),
    email: z.email("Invalid email").transform((v) => v.toLowerCase()),
    role: z.enum(["OWNER", "DISPATCHER", "ACCOUNTANT", "FLEET", "DRIVER"]),
    driverId: z.string().optional().transform((v) => v || null),
    dispatcherId: z.string().optional().transform((v) => v || null),
    active: z.boolean().default(true),
    password: z.string().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.role === "DRIVER" && !v.driverId) ctx.addIssue({ code: "custom", path: ["driverId"], message: "Pick the driver profile this login belongs to" });
  });
export type UserInput = z.input<typeof userSchema>;

/** Owners must always keep at least one other active owner before losing owner access. */
async function assertOwnerRemains(userId: string, nextRole: string, nextActive: boolean) {
  if (nextRole === "OWNER" && nextActive) return;
  const current = await db.user.findUnique({ where: { id: userId }, select: { role: true, active: true } });
  if (current?.role !== "OWNER" || !current.active) return;
  const owners = await db.user.count({ where: { role: "OWNER", active: true } });
  if (owners <= 1) throw new RuleError("This is the last active Owner. Add another Owner first.");
}

export async function saveUser(id: string | null, input: UserInput): Promise<ActionResult> {
  try {
    const me = await assertPermission("users:manage");
    const parsed = userSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    const links = {
      driverId: v.role === "DRIVER" ? v.driverId : null,
      dispatcherId: v.role === "DISPATCHER" ? v.dispatcherId : null,
    };

    if (id) {
      if (id === me.id && (!v.active || v.role !== me.role)) throw new RuleError("You can't change your own role or deactivate yourself.");
      await assertOwnerRemains(id, v.role, v.active);
      await db.$transaction(async (tx) => {
        const before = await tx.user.findUniqueOrThrow({ where: { id }, select: { role: true, active: true } });
        // Role change or deactivation signs the user out everywhere.
        const revoke = before.role !== v.role || (before.active && !v.active);
        await tx.user.update({ where: { id }, data: { name: v.name, email: v.email, role: v.role, active: v.active, ...links, ...(revoke && { sessionsValidAfter: sessionCutoffNow() }) } });
        await audit(tx, { userId: me.id, action: "USER_UPDATED", entityType: "User", entityId: id, summary: `${v.name} updated (${v.role}${v.active ? "" : ", deactivated"})` });
      });
    } else {
      const pw = password.safeParse(v.password ?? "");
      if (!pw.success) return { ok: false, error: "Please fix the highlighted fields.", fieldErrors: { password: pw.error.issues[0].message } };
      const passwordHash = await bcrypt.hash(pw.data, 10);
      await db.$transaction(async (tx) => {
        const row = await tx.user.create({ data: { name: v.name, email: v.email, role: v.role, active: v.active, passwordHash, ...links } });
        await audit(tx, { userId: me.id, action: "USER_CREATED", entityType: "User", entityId: row.id, summary: `${v.name} added as ${v.role}` });
      });
    }
    revalidateAll();
    return { ok: true, message: id ? `${v.name} updated.` : `${v.name} can now sign in.` };
  } catch (e) {
    return fail(e);
  }
}

export async function resetPassword(id: string, newPassword: string): Promise<ActionResult> {
  try {
    const me = await assertPermission("users:manage");
    const pw = password.safeParse(newPassword);
    if (!pw.success) return { ok: false, error: pw.error.issues[0].message };
    // A reset also signs the user out of every device.
    const user = await db.user.update({ where: { id }, data: { passwordHash: await bcrypt.hash(pw.data, 10), sessionsValidAfter: sessionCutoffNow() } });
    await audit(db, { userId: me.id, action: "USER_PASSWORD_RESET", entityType: "User", entityId: id, summary: `Password reset for ${user.name}` });
    return { ok: true, message: `Password reset for ${user.name}.` };
  } catch (e) {
    return fail(e);
  }
}
