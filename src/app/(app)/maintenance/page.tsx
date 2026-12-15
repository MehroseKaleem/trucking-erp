import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { getComplianceItems } from "@/lib/compliance";
import { MaintenanceView } from "./maintenance-view";

export const metadata = { title: "Maintenance · Trucking ERP" };

export default async function MaintenancePage() {
  const user = await requireUser("maintenance:view");
  const [records, trucks, trailers, compliance, tires] = await Promise.all([
    db.maintenanceRecord.findMany({
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      include: { truck: { select: { unitNumber: true } }, trailer: { select: { unitNumber: true } } },
    }),
    db.truck.findMany({ orderBy: { unitNumber: "asc" }, select: { id: true, unitNumber: true, make: true, model: true, odometer: true, status: true } }),
    db.trailer.findMany({ orderBy: { unitNumber: "asc" }, select: { id: true, unitNumber: true, type: true, status: true, reeferEngineHours: true } }),
    getComplianceItems(),
    db.tireRecord.findMany({ orderBy: [{ dateChanged: "desc" }], include: { truck: { select: { unitNumber: true } } } }),
  ]);
  // Equipment items due within 60 days (or overdue) belong on this screen.
  const upcoming = compliance.filter((c) => (c.area === "Truck" || c.area === "Trailer") && c.days !== null && c.days <= 60);
  return <MaintenanceView records={records} trucks={trucks} trailers={trailers} upcoming={upcoming} canEdit={can(user.role, "maintenance:edit")} tires={tires} />;
}
