import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { getFleetData } from "../trucks/fleet-data";
import { FleetView } from "../trucks/fleet-view";

export const metadata = { title: "Trailers · Trucking ERP" };

export default async function TrailersPage() {
  const user = await requireUser("fleet:view");
  return <FleetView tab="trailers" data={await getFleetData()} canEdit={can(user.role, "fleet:edit")} canOwners={can(user.role, "owners:edit")} />;
}
