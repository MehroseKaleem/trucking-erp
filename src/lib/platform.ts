import "server-only";
import type { CurrentUser } from "./auth";

/** People who can add companies (comma-separated emails in PLATFORM_ADMIN_EMAILS). Each company's data stays apart. */
export function isPlatformAdmin(user: Pick<CurrentUser, "email" | "role"> | null): boolean {
  if (!user || user.role !== "OWNER") return false;
  const list = (process.env.PLATFORM_ADMIN_EMAILS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  return list.includes(user.email.toLowerCase());
}
