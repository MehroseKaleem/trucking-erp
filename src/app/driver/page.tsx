import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getLists } from "@/lib/lists";
import { canViewDoc } from "@/lib/doc-access";
import { driverScope } from "@/lib/doc-scope";
import { syncTasks } from "@/lib/tasks";
import { AppSettingsProvider } from "@/components/common/lists-context";
import { DriverPortal } from "./portal";

export const metadata = { title: "Driver Portal · Trucking ERP" };

export default async function DriverPage() {
  const user = await requireUser();
  if (user.role !== "DRIVER" || !user.driverId) redirect("/dashboard");
  await syncTasks({ sendReminders: true }).catch(() => undefined);

  const driver = await db.driver.findUniqueOrThrow({
    where: { id: user.driverId },
    include: {
      truck: {
        select: {
          id: true, unitNumber: true, make: true, model: true, year: true, status: true, truckType: true,
          insideLengthIn: true, insideWidthIn: true, insideHeightIn: true, rearDoorWidthIn: true, rearDoorHeightIn: true, sideDoorWidthIn: true, sideDoorHeightIn: true,
          deckHeightIn: true, liftgateWidthIn: true, liftgateDepthIn: true, liftgateCapacityLbs: true, maxPayloadLbs: true, equipment: { select: { item: true, count: true } },
        },
      },
    },
  });
  const [active, due, statements, company, lists, scope, tasks, timeOff] = await Promise.all([
    db.load.findFirst({
      where: { driverId: driver.id, status: { in: ["BOOKED", "AT_PICKUP", "IN_TRANSIT"] } },
      orderBy: { pickupDate: "asc" },
      include: { stops: { orderBy: { sequence: "asc" } }, customer: { select: { name: true } }, trailer: { select: { id: true, unitNumber: true } }, truck: { select: { id: true, unitNumber: true } } },
    }),
    db.settlement.findMany({ where: { driverId: driver.id, status: "DUE", statementId: null }, orderBy: { createdAt: "desc" }, include: { load: { select: { loadNumber: true } } } }),
    // Earnings come from pay statements: every line (load pay, bonus, reimbursement, repayment) shows here.
    db.payStatement.findMany({ where: { driverId: driver.id }, orderBy: [{ payDate: "desc" }], take: 26, include: { lines: { orderBy: { sortOrder: "asc" } } } }),
    db.company.findFirst({ select: { hosEnabled: true, phone: true } }),
    getLists(),
    driverScope(driver.id),
    db.task.findMany({ where: { status: "OPEN", assigneeIds: { has: user.id } }, orderBy: { dueDate: "asc" } }),
    db.timeOffRequest.findMany({ where: { personType: "DRIVER", personId: driver.id }, orderBy: { startDate: "desc" }, take: 10 }),
  ]);

  // My DOT papers: my truck, my trailer, my load, my CDL and medical card, and the company papers.
  const policyIds = (await db.policyUnit.findMany({ where: { removedOn: null, OR: [{ truckId: { in: scope.truckIds } }, { trailerId: { in: scope.trailerIds } }] }, select: { policyId: true } })).map((p) => p.policyId);
  const docs = await db.document.findMany({
    where: {
      fileName: { not: null },
      OR: [
        { entityType: "Driver", entityId: driver.id },
        { entityType: "Truck", entityId: { in: scope.truckIds } },
        { entityType: "Trailer", entityId: { in: scope.trailerIds } },
        ...(active ? [{ entityType: "Load", entityId: active.id }] : []),
        { entityType: "Company" },
        { entityType: "InsurancePolicy", entityId: { in: policyIds } },
      ],
    },
    omit: { fileData: true },
    orderBy: [{ entityType: "asc" }, { category: "asc" }],
  });
  const trailer = active?.trailer ?? null;
  const truckNo = active?.truck?.unitNumber ?? driver.truck?.unitNumber;
  const papers = docs
    .filter((d) => canViewDoc(user, d, scope))
    .map((d) => ({
      id: d.id, name: d.name, category: d.category, mimeType: d.mimeType, expiresAt: d.expiresAt?.toISOString().slice(0, 10) ?? null,
      group: d.entityType === "Driver" ? "Me (CDL, medical card)" : d.entityType === "Truck" ? `Truck — Unit ${truckNo}` : d.entityType === "Trailer" ? `Trailer — ${trailer?.unitNumber}` : d.entityType === "Load" ? `Load — ${active?.loadNumber}` : "Company papers",
    }));

  return (
    <AppSettingsProvider lists={lists} hosEnabled={company?.hosEnabled ?? true}>
      <DriverPortal
        ownerId={user.impersonatorId}
        driverId={driver.id}
        dispatchPhone={company?.phone ?? null}
        driver={{
          name: driver.name, cdlNumber: driver.cdlNumber, hosHoursLeft: Number(driver.hosHoursLeft), currentLocation: driver.currentLocation,
          truck: driver.truck, payMethod: driver.payMethod, payRate: driver.payRate,
        }}
        load={active}
        due={due}
        statements={statements}
        papers={papers}
        tasks={tasks}
        timeOff={timeOff}
      />
    </AppSettingsProvider>
  );
}
