"use server";

import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import type { Role } from "@prisma/client";
import { db, rawDb, runAsCompany } from "@/lib/db";
import { audit } from "@/lib/audit";
import { createSession, destroySession, getCurrentUser } from "@/lib/auth";
import { homeFor } from "@/lib/permissions";
import { headers } from "next/headers";
import { clearFailures, lockedMinutes, recordFailure } from "@/lib/rate-limit";

// Compared against when the email is unknown, so failed lookups cost the same time as wrong passwords.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password-placeholder", 10);

export type LoginState = { error?: string };

export async function login(_: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  const next = String(form.get("next") ?? "");
  if (!email || !password) return { error: "Enter your email and password." };
  if (email.length > 254 || password.length > 128) return { error: "Invalid email or password." };

  const ip = ((await headers()).get("x-forwarded-for") ?? "local").split(",")[0].trim();
  const keys = [`email:${email}`, `ip:${ip}`];
  const wait = lockedMinutes(keys);
  if (wait) return { error: `Too many failed attempts. Try again in ${wait} minute${wait === 1 ? "" : "s"}.` };

  // Email addresses are unique across all companies, so sign-in looks at every company.
  const user = await rawDb.user.findUnique({ where: { email } });
  // Always run bcrypt so the response time doesn't reveal whether the email exists.
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !user.active || !ok) {
    recordFailure(keys);
    return { error: "Invalid email or password." };
  }
  clearFailures(keys);

  await createSession(user);
  await runAsCompany(user.companyId, async () => {
    await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await audit(db, { userId: user.id, action: "USER_LOGIN", entityType: "User", entityId: user.id, summary: `${user.name} signed in` });
  });

  // Only same-site paths like "/loads" — never "//evil.com" or "/\evil.com".
  const safeNext = /^\/(?![/\\])/.test(next) ? next : null;
  redirect(user.role === "DRIVER" ? "/driver" : safeNext ?? homeFor(user.role));
}

export async function logout() {
  await destroySession();
  redirect("/login");
}


/**
 * Demo only: an Owner can view the app as another user (by id or by role).
 * Nobody else can switch. The real Owner is remembered so they can switch back.
 */
export async function switchPersona(target: { userId?: string; role?: Role }) {
  if (process.env.ENABLE_DEMO_PERSONAS !== "true") throw new Error("Persona switching is disabled.");
  const me = await getCurrentUser();
  if (!me) redirect("/login");
  const ownerId = me.impersonatorId ?? (me.role === "OWNER" ? me.id : null);
  if (!ownerId) throw new Error("Only an Owner can switch personas.");

  const user = target.userId
    ? await db.user.findUnique({ where: { id: target.userId } })
    : await db.user.findFirst({ where: { role: target.role, active: true }, orderBy: { createdAt: "asc" } });
  if (!user || !user.active) throw new Error("No user found for that persona.");

  await createSession(user, ownerId);
  if (user.id !== ownerId) {
    await audit(db, { userId: ownerId, action: "USER_IMPERSONATED", entityType: "User", entityId: user.id, summary: `Owner viewed the app as ${user.name}` });
  }
  redirect(homeFor(user.role));
}
