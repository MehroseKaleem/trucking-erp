import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { getDispatchResources, getLoadRows } from "@/lib/queries";
import { BoardView } from "./board-view";

export const metadata = { title: "Dispatch Board · Trucking ERP" };

export default async function DispatchPage() {
  const user = await requireUser("dispatch");
  const [loads, resources] = await Promise.all([getLoadRows("board", 1000, user.role === "DISPATCHER" ? user.dispatcherId : null), getDispatchResources(can(user.role, "driverpay:view"))]);
  return (
    <BoardView
      loads={loads}
      resources={resources}
      perms={{
        edit: can(user.role, "loads:edit"),
        dispatch: can(user.role, "dispatch"),
        status: can(user.role, "loads:status"),
        ar: can(user.role, "ar:edit"),
      }}
    />
  );
}
