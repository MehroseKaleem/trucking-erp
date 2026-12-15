import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { COMPANY_TZ } from "@/lib/dates";
import { emailConfigured } from "@/lib/email";
import { getAssignments } from "@/lib/tasks";
import { SettingsView } from "./settings-view";
import { isPlatformAdmin } from "@/lib/platform";

export const metadata = { title: "Settings · Trucking ERP" };

// Settings are for the Admin (Owner) only — other roles cannot see or change them.
export default async function SettingsPage() {
  const me = await requireUser("settings:manage");
  const [company, counts, listRows, users, assignments, owners, companyShares] = await Promise.all([
    db.company.findFirst(),
    Promise.all([db.load.count(), db.driver.count(), db.truck.count(), db.invoice.count(), db.settlement.count(), db.auditLog.count(), db.document.count()]),
    db.listItem.findMany({ orderBy: [{ kind: "asc" }, { sortOrder: "asc" }] }),
    db.user.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, role: true } }),
    getAssignments(),
    db.owner.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.ownerShare.findMany({ where: { scope: "COMPANY", effectiveTo: null }, select: { ownerId: true, bps: true, category: true } }),
  ]);
  return (
    <SettingsView
      company={{
        name: company?.name ?? "",
        dotNumber: company?.dotNumber ?? "",
        mcNumber: company?.mcNumber ?? "",
        address: company?.address ?? "",
        phone: company?.phone ?? "",
        email: company?.email ?? "",
        defaultPaymentTerms: String(company?.defaultPaymentTerms ?? 30),
        hosPlanningMph: String(company?.hosPlanningMph ?? 55),
        hosMaxHours: String(company?.hosMaxHours ?? 11),
        hosEnabled: company?.hosEnabled ?? true,
        expiredPaperPolicy: (company?.expiredPaperPolicy as "WARN" | "BLOCK") ?? "WARN",
        reminderDays: company?.reminderDays ?? "60,30,14,7,0",
        driverPayLagDays: String(company?.driverPayLagDays ?? 10),
        dispatcherPayLagDays: String(company?.dispatcherPayLagDays ?? 3),
        minPayPct: String((company?.minPayBps ?? 0) / 100),
        maxPayPct: String((company?.maxPayBps ?? 5000) / 100),
      }}
      listRows={listRows}
      users={users}
      assignments={assignments}
      owners={owners}
      companyShares={companyShares}
      emailReady={emailConfigured()}
      timeZone={COMPANY_TZ}
      demoPersonas={process.env.ENABLE_DEMO_PERSONAS === "true"}
      impersonating={!!me.impersonatorId}
      platformAdmin={isPlatformAdmin(me)}
      counts={{ loads: counts[0], drivers: counts[1], trucks: counts[2], invoices: counts[3], settlements: counts[4], audit: counts[5], documents: counts[6] }}
    />
  );
}
