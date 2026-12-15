// Edge-safe session token helpers (used by middleware and server code).
import { SignJWT, jwtVerify } from "jose";
import type { Role } from "@prisma/client";

export const SESSION_COOKIE = "terp_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours

// actorId: set only when an Owner is viewing the app as another user (demo persona switch).
export type SessionPayload = { uid: string; role: Role; actorId?: string; iat?: number };

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("AUTH_SECRET must be set (32+ chars)");
  return new TextEncoder().encode(s);
}

export async function signSession(p: SessionPayload): Promise<string> {
  return new SignJWT(p)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(secret());
}

export async function verifySession(token: string | undefined): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    return { uid: payload.uid as string, role: payload.role as Role, actorId: (payload.actorId as string | undefined) ?? undefined, iat: payload.iat };
  } catch {
    return null;
  }
}
