import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/session-token";

/**
 * Clears a session cookie that is no longer valid (password reset, deactivation, role change)
 * and sends the user to the login page. Without this, middleware would keep treating the
 * still-signed cookie as a session and bounce between /login and the home page.
 */
export function GET(req: NextRequest) {
  const res = NextResponse.redirect(new URL("/login?expired=1", req.url));
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
