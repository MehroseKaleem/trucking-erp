import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { COMPANY_TZ } from "@/lib/dates";
import { SettingsView } from "./settings-view";

export const metadata = { title: "Settings · Trucking ERP" };

export default async function SettingsPage() {
  const me = await requireUser("settings:manage");
  const [company, counts] = await Promise.all([
    db.company.findFirst(),
    Promise.all([db.load.count(), db.driver.count(), db.truck.count(), db.invoice.count(), db.settlement.count(), db.auditLog.count(), db.document.count()]),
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
      }}
      timeZone={COMPANY_TZ}
      demoPersonas={process.env.ENABLE_DEMO_PERSONAS === "true"}
      impersonating={!!me.impersonatorId}
      counts={{ loads: counts[0], drivers: counts[1], trucks: counts[2], invoices: counts[3], settlements: counts[4], audit: counts[5], documents: counts[6] }}
    />
  );
}
