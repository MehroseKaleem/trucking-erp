import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/session-token";
import { homeFor } from "@/lib/permissions";

const PUBLIC = ["/login"];

// First gate only: pages and server actions re-check the user's role from the database.
export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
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
  if (session.role === "DRIVER" && !inPortal) return NextResponse.redirect(new URL("/driver", req.url));
  if (session.role !== "DRIVER" && inPortal) return NextResponse.redirect(new URL(homeFor(session.role), req.url));

  if (pathname === "/") return NextResponse.redirect(new URL(homeFor(session.role), req.url));

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|svg|jpg|ico)$).*)"],
};
