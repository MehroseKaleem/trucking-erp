import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { TopBar } from "@/components/shell/topbar";
import { Sidebar, MobileTabs } from "@/components/shell/sidebar";
import type { BadgeKey } from "@/components/shell/nav";
import { DeniedNotice } from "@/components/shell/denied-notice";
import { Suspense } from "react";
import { ShaderBackground } from "@/components/fx/shader-background";
import { FxProvider } from "@/components/fx/fx-provider";
import { AppSettingsProvider } from "@/components/common/lists-context";
import { getLists } from "@/lib/lists";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  // Persona switching (demo) is for Owners only — never shown to other roles.
  const demo = process.env.ENABLE_DEMO_PERSONAS === "true" && (user.role === "OWNER" || !!user.impersonatorId);

  const [company, openLoads, settlementsDue, unpaidInvoices, personas, lists, unread, openTasks] = await Promise.all([
    db.company.findFirst({ select: { name: true, dotNumber: true, hosEnabled: true } }),
    db.load.count({ where: { status: { in: ["AVAILABLE", "BOOKED", "AT_PICKUP", "IN_TRANSIT"] } } }),
    db.settlement.count({ where: { status: "DUE" } }),
    db.invoice.count({ where: { status: "UNPAID" } }),
    demo
      ? db.user.findMany({ where: { active: true }, select: { id: true, name: true, role: true }, orderBy: [{ role: "asc" }, { name: "asc" }] })
      : Promise.resolve([]),
    getLists(),
    db.notification.count({ where: { userId: user.id, readAt: null } }),
    db.task.count({ where: { status: "OPEN", assigneeIds: { has: user.id } } }),
  ]);
  const badges: Record<BadgeKey, number> = { openLoads, settlementsDue, unpaidInvoices, openTasks };

  return (
    <AppSettingsProvider lists={lists} hosEnabled={company?.hosEnabled ?? true}>
    <div className="min-h-dvh">
      <ShaderBackground intensity={0.85} />
      <FxProvider />
      <TopBar
        company={company ?? { name: "Your Company", dotNumber: "—" }}
        user={{ id: user.id, name: user.name, role: user.role }}
        personas={personas}
        demo={demo}
        unread={unread}
      />
      <MobileTabs role={user.role} badges={badges} />
      <div className="flex">
        <Sidebar role={user.role} badges={badges} />
        <main className="min-w-0 flex-1 px-4 py-6 md:px-8 md:py-8 lg:px-12">
          <Suspense>
            <DeniedNotice />
          </Suspense>
          {children}
        </main>
      </div>
    </div>
    </AppSettingsProvider>
  );
}
