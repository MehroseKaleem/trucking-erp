import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { DriversView } from "./drivers-view";

export const metadata = { title: "Drivers · Trucking ERP" };

export default async function DriversPage() {
  const user = await requireUser("drivers:view");
  const [drivers, trucks, settlements] = await Promise.all([
    db.driver.findMany({
      orderBy: [{ active: "desc" }, { name: "asc" }],
      include: {
        truck: { select: { id: true, unitNumber: true, make: true } },
        loads: {
          where: { status: { in: ["BOOKED", "AT_PICKUP", "IN_TRANSIT"] } },
          select: { loadNumber: true, status: true },
          take: 1,
        },
      },
    }),
    db.truck.findMany({ orderBy: { unitNumber: "asc" }, select: { id: true, unitNumber: true, make: true, status: true } }),
    db.settlement.groupBy({ by: ["driverId", "status"], _sum: { netCents: true } }),
  ]);

  const pay = (driverId: string, status: "DUE" | "PAID") =>
    settlements.find((s) => s.driverId === driverId && s.status === status)?._sum.netCents ?? 0;

  return (
    <DriversView
      canEdit={can(user.role, "drivers:edit")}
      trucks={trucks}
      drivers={drivers.map((d) => ({
        ...d,
        hosHoursLeft: Number(d.hosHoursLeft),
        currentLoad: d.loads[0] ?? null,
        netDueCents: pay(d.id, "DUE"),
        netPaidCents: pay(d.id, "PAID"),
      }))}
    />
  );
}
