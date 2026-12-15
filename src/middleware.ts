import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/session-token";
import { homeFor } from "@/lib/permissions";

const PUBLIC = ["/login"];
// Open to everyone (signed in or not): online driver application, SMS policy, app manifest, daily cron (secret-protected).
const OPEN = ["/apply", "/sms-policy", "/manifest.webmanifest", "/sw.js", "/api/cron"];
// Besides their portal, drivers may open their papers, pay statement PDFs and the SMS policy.
const DRIVER_ALLOWED = ["/api/documents", "/api/statements", "/print/statement", "/api/auth"];

// First gate only: pages and server actions re-check the user's role from the database.
export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (OPEN.some((p) => pathname.startsWith(p))) return NextResponse.next();
  const session = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);

  if (PUBLIC.some((p) => pathname.startsWith(p))) {
    if (session) return NextResponse.redirect(new URL(homeFor(session.role), req.url));
    return NextResponse.next();
  }

  if (!session) {
    const url = new URL("/login", req.url);
    if (pathname !== "/") url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  // Drivers only use the in-cab portal; nobody else uses it.
  const inPortal = pathname.startsWith("/driver") && !pathname.startsWith("/drivers");
  if (session.role === "DRIVER" && !inPortal && !DRIVER_ALLOWED.some((p) => pathname.startsWith(p))) return NextResponse.redirect(new URL("/driver", req.url));
  if (session.role !== "DRIVER" && inPortal) return NextResponse.redirect(new URL(homeFor(session.role), req.url));

  if (pathname === "/") return NextResponse.redirect(new URL(homeFor(session.role), req.url));

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|svg|jpg|ico)$).*)"],
};
