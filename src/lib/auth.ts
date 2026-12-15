import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { rawDb as db } from "./db";
import { can, homeFor, type Permission } from "./permissions";
import { SESSION_COOKIE, SESSION_TTL_SECONDS, signSession, verifySession } from "./session-token";
import type { Role } from "@prisma/client";

export type CurrentUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  driverId: string | null;
  dispatcherId: string | null;
  /** Set when an Owner is viewing the app as this user (demo persona switch). */
  impersonatorId: string | null;
  /** The company this person works for; all data is limited to it. */
  companyId: string | null;
};

export async function createSession(user: { id: string; role: Role }, actorId?: string) {
  const token = await signSession({ uid: user.id, role: user.role, ...(actorId && actorId !== user.id ? { actorId } : {}) });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function destroySession() {
  (await cookies()).delete(SESSION_COOKIE);
}

/** Current signed-in user, or null. Cached per request. Role always comes from the database. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const session = await verifySession(token);
  if (!session) return null;
  const user = await db.user.findUnique({
    where: { id: session.uid },
    select: { id: true, name: true, email: true, role: true, active: true, driverId: true, dispatcherId: true, sessionsValidAfter: true, companyId: true },
  });
  if (!user || !user.active) return null;
  // Reject sessions issued before a password change/reset, deactivation or role change.
  if (!session.iat || session.iat < Math.floor(user.sessionsValidAfter.getTime() / 1000)) return null;

  let impersonatorId: string | null = null;
  if (session.actorId) {
    // A switched persona is only valid while the real user is still an active Owner and demo mode is on.
    const actor = await db.user.findUnique({ where: { id: session.actorId }, select: { role: true, active: true } });
    if (process.env.ENABLE_DEMO_PERSONAS !== "true" || !actor?.active || actor.role !== "OWNER") return null;
    impersonatorId = session.actorId;
  }
  return { id: user.id, name: user.name, email: user.email, role: user.role, driverId: user.driverId, dispatcherId: user.dispatcherId, impersonatorId, companyId: user.companyId };
});

/** For pages: redirect to login when signed out, or to the role's home page when lacking permission. */
export async function requireUser(perm?: Permission): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) {
    // A cookie that no longer maps to a valid session must be cleared, or middleware loops.
    const hasCookie = (await cookies()).has(SESSION_COOKIE);
    redirect(hasCookie ? "/api/auth/signout" : "/login");
  }
  if (perm && !can(user.role, perm)) redirect(user.role === "DRIVER" ? "/driver" : `${homeFor(user.role)}?denied=1`);
  return user;
}

export class AuthError extends Error {}

/** For server actions: throw instead of redirecting. */
export async function assertPermission(perm: Permission): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new AuthError("You are signed out. Please sign in again.");
  if (!can(user.role, perm)) throw new AuthError("Your role does not allow this action.");
  return user;
}

/** Sign out every existing session of a user (whole-second precision so a freshly issued token stays valid). */
export function sessionCutoffNow(): Date {
  return new Date(Math.floor(Date.now() / 1000) * 1000);
}
