import type { Prisma } from "@prisma/client";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { getLoadProfit, getReport, getWeeklyPnl } from "@/lib/reports";
import { fromZonedTime } from "date-fns-tz";
import { COMPANY_TZ, todayInCompanyTz } from "@/lib/dates";
import { ReportsView } from "./reports-view";

export const metadata = { title: "Reports & Analytics · Trucking ERP" };

const isDay = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
const PAGE = 50;

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; from?: string; to?: string; action?: string; user?: string; q?: string; page?: string }>;
}) {
  const me = await requireUser("reports:view");
  const sp = await searchParams;
  const today = todayInCompanyTz();
  const range = { from: isDay(sp.from) ? sp.from! : `${today.slice(0, 4)}-01-01`, to: isDay(sp.to) ? sp.to! : today };
  const tab = sp.tab === "fleet" || sp.tab === "audit" || sp.tab === "weekly" || sp.tab === "loads" || sp.tab === "estimator" ? sp.tab : "pnl";
  const canAudit = can(me.role, "audit:view");

  const report = tab === "pnl" || tab === "fleet" ? await getReport(range) : null;
  const weekly = tab === "weekly" ? await getWeeklyPnl(range) : null;
  const byLoad = tab === "loads" ? await getLoadProfit(range) : null;

  let audit = null;
  if (tab === "audit" && canAudit) {
    const page = Math.max(1, Number(sp.page) || 1);
    const where: Prisma.AuditLogWhereInput = {
      createdAt: { gte: fromZonedTime(`${range.from}T00:00:00`, COMPANY_TZ), lte: fromZonedTime(`${range.to}T23:59:59.999`, COMPANY_TZ) },
      ...(sp.action && { action: { startsWith: sp.action } }),
      ...(sp.user && { userId: sp.user }),
      ...(sp.q && { summary: { contains: sp.q, mode: "insensitive" as const } }),
    };
    const [rows, total, users] = await Promise.all([
      db.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE, take: PAGE, include: { user: { select: { name: true, role: true } } } }),
      db.auditLog.count({ where }),
      db.user.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    ]);
    audit = { rows, total, page, pages: Math.max(1, Math.ceil(total / PAGE)), users };
  }

  return <ReportsView tab={tab} range={range} report={report} weekly={weekly} byLoad={byLoad} audit={audit} canAudit={canAudit} canExport={can(me.role, "reports:export")} />;
}
