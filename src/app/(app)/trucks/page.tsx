import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { getFleetData } from "./fleet-data";
import { FleetView } from "./fleet-view";

export const metadata = { title: "Trucks · Trucking ERP" };

export default async function TrucksPage() {
  const user = await requireUser("fleet:view");
  return <FleetView tab="trucks" data={await getFleetData()} canEdit={can(user.role, "fleet:edit")} canOwners={can(user.role, "owners:edit")} />;
}
