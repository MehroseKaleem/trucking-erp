import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { IncidentsView } from "./incidents-view";

export const metadata = { title: "Incidents & Delays · Trucking ERP" };

export default async function IncidentsPage() {
  const user = await requireUser("incidents:report");
  const money = can(user.role, "incidents:money");
  const [rows, drivers, trucks, loads] = await Promise.all([
    db.incident.findMany({ orderBy: { createdAt: "desc" }, include: { load: { select: { loadNumber: true } } } }),
    db.driver.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.truck.findMany({ orderBy: { unitNumber: "asc" }, select: { id: true, unitNumber: true } }),
    db.load.findMany({ orderBy: { pickupDate: "desc" }, take: 200, select: { id: true, loadNumber: true } }),
  ]);
  // The money impact is never sent to roles that may not see it.
  const safe = rows.map((r) => (money ? r : { ...r, lateFeeCents: 0, cancellationCostCents: 0, lostRevenueCents: 0 }));
  return <IncidentsView rows={safe} drivers={drivers} trucks={trucks} loads={loads} money={money} />;
}
