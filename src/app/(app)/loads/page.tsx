import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { getCustomerOptions, getDispatchResources, getLoadRows } from "@/lib/queries";
import { LoadsView } from "./loads-view";

export const metadata = { title: "Loads · Trucking ERP" };

export default async function LoadsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const user = await requireUser("loads:view");
  const { status } = await searchParams;
  const [loads, customers, resources] = await Promise.all([getLoadRows(), getCustomerOptions(), getDispatchResources()]);
  return (
    <LoadsView
      loads={loads}
      customers={customers}
      resources={resources}
      initialStatus={status}
      perms={{
        edit: can(user.role, "loads:edit"),
        dispatch: can(user.role, "dispatch"),
        status: can(user.role, "loads:status"),
        ar: can(user.role, "ar:edit"),
      }}
    />
  );
}
