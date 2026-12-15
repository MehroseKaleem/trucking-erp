import "server-only";
import type { LoadStatus, Prisma } from "@prisma/client";
import { addDays } from "date-fns";
import { audit } from "./audit";
import { driverGrossCents, driverNetCents, loadTotalCents, payableMiles } from "./pay";
import { fromDateInput, todayInCompanyTz } from "./dates";
import { can } from "./permissions";
import type { CurrentUser } from "./auth";

type Tx = Prisma.TransactionClient;

export class WorkflowError extends Error {}

/** Allowed forward moves on the dispatch pipeline (plus Unassign). */
export const TRANSITIONS: Record<LoadStatus, LoadStatus[]> = {
  AVAILABLE: [],                         // use dispatchLoad()
  BOOKED: ["AT_PICKUP", "IN_TRANSIT", "AVAILABLE"],
  AT_PICKUP: ["IN_TRANSIT"],
  IN_TRANSIT: ["DELIVERED"],
  DELIVERED: ["INVOICED"],
  INVOICED: ["PAID"],
  PAID: [],
  CANCELLED: [],
};

export const NEXT_STEP: Partial<Record<LoadStatus, LoadStatus>> = {
  BOOKED: "AT_PICKUP",
  AT_PICKUP: "IN_TRANSIT",
  IN_TRANSIT: "DELIVERED",
  DELIVERED: "INVOICED",
  INVOICED: "PAID",
};

const LABEL: Record<LoadStatus, string> = {
  AVAILABLE: "Available", BOOKED: "Booked", AT_PICKUP: "At Pickup", IN_TRANSIT: "In Transit",
  DELIVERED: "Delivered", INVOICED: "Invoiced", PAID: "Paid", CANCELLED: "Cancelled",
};

function assertCanMove(user: CurrentUser, load: { driverId: string | null }, to: LoadStatus) {
  if (to === "INVOICED" || to === "PAID") {
    if (!can(user.role, "ar:edit")) throw new WorkflowError("Only Owner or Accounting can invoice or record payment.");
    return;
  }
  if (can(user.role, "loads:status")) return;
  // Drivers may update their own trip from the in-cab portal.
  if (user.role === "DRIVER" && user.driverId && load.driverId === user.driverId && (to === "AT_PICKUP" || to === "IN_TRANSIT" || to === "DELIVERED")) return;
  throw new WorkflowError("Your role does not allow changing load status.");
}

export async function nextInvoiceNumber(tx: Tx): Promise<string> {
  const last = await tx.invoice.findFirst({ orderBy: { number: "desc" }, select: { number: true } });
  const n = last ? parseInt(last.number.replace(/\D/g, ""), 10) + 1 : 1001;
  return `INV-${n}`;
}

/** Move a load to `to`, applying every side effect of that step. Runs inside a transaction. */
export type InvoiceOptions = { number?: string; amountCents?: number; recipient?: string | null; kind?: "BROKER" | "CUSTOMER"; issueDate?: Date };

export async function transitionLoad(tx: Tx, user: CurrentUser, loadId: string, to: LoadStatus, invoiceOpts?: InvoiceOptions) {
  const load = await tx.load.findUnique({
    where: { id: loadId },
    include: { stops: { orderBy: { sequence: "asc" } }, customer: true, settlement: true, invoice: true },
  });
  if (!load) throw new WorkflowError("Load not found.");
  if (!TRANSITIONS[load.status].includes(to)) {
    throw new WorkflowError(`${load.loadNumber} is ${LABEL[load.status]} and cannot move to ${LABEL[to]}.`);
  }
  assertCanMove(user, load, to);

  // Optimistic guard: only update if nobody changed the status in the meantime.
  const now = new Date();
  const data: Prisma.LoadUncheckedUpdateManyInput = { status: to };
  if (to === "IN_TRANSIT") data.pickedUpAt = now;
  if (to === "DELIVERED") data.deliveredAt = now;
  if (to === "AVAILABLE") {
    // A load removed from a driver moves to the holding area with its rate con, until it is put back or deleted for good.
    Object.assign(data, { driverId: null, truckId: null, trailerId: null, lockedPayMethod: null, lockedPayRate: null, dispatchedAt: null, holding: true });
  }
  const res = await tx.load.updateMany({ where: { id: load.id, status: load.status }, data });
  if (res.count !== 1) throw new WorkflowError(`${load.loadNumber} was just updated by someone else. Refresh and try again.`);

  const lastStop = load.stops[load.stops.length - 1];

  switch (to) {
    case "AVAILABLE": {
      if (load.driverId) await tx.driver.update({ where: { id: load.driverId }, data: { status: "AVAILABLE" } });
      if (load.trailerId) await tx.trailer.update({ where: { id: load.trailerId }, data: { status: "AVAILABLE" } });
      break;
    }
    case "AT_PICKUP": {
      if (load.truckId) await tx.truck.update({ where: { id: load.truckId }, data: { status: "IN_TRANSIT" } });
      break;
    }
    case "IN_TRANSIT": {
      if (load.truckId) await tx.truck.update({ where: { id: load.truckId }, data: { status: "IN_TRANSIT" } });
      const pickups = load.stops.filter((s) => s.type === "PICKUP" && !s.completedAt).map((s) => s.id);
      if (pickups.length) await tx.stop.updateMany({ where: { id: { in: pickups } }, data: { completedAt: now } });
      if (load.driverId && load.stops[0]) {
        await tx.driver.update({ where: { id: load.driverId }, data: { currentLocation: `${load.stops[0].city}, ${load.stops[0].state}` } });
      }
      break;
    }
    case "DELIVERED": {
      if (!load.driverId) throw new WorkflowError("Load has no driver.");
      await tx.stop.updateMany({ where: { loadId: load.id, completedAt: null }, data: { completedAt: now } });
      // Driver becomes Available at the destination.
      await tx.driver.update({
        where: { id: load.driverId },
        data: { status: "AVAILABLE", currentLocation: lastStop ? `${lastStop.city}, ${lastStop.state}` : undefined },
      });
      if (load.truckId) await tx.truck.update({ where: { id: load.truckId }, data: { status: "AVAILABLE" } });
      if (load.trailerId) await tx.trailer.update({ where: { id: load.trailerId }, data: { status: "AVAILABLE" } });

      // Settlement uses the pay terms locked at dispatch.
      if (!load.settlement) {
        const driver = await tx.driver.findUniqueOrThrow({ where: { id: load.driverId } });
        const terms = {
          payMethod: load.lockedPayMethod ?? driver.payMethod,
          payRate: load.lockedPayRate ?? driver.payRate,
        };
        const gross = driverGrossCents(terms, load);
        // Fuel is a company cost: nothing is taken out of the driver's load pay.
        const settlement = await tx.settlement.create({
          data: {
            loadId: load.id,
            driverId: load.driverId,
            miles: payableMiles(terms.payMethod, load),
            payMethod: terms.payMethod,
            payRate: terms.payRate,
            grossCents: gross,
            advanceCents: 0,
            netCents: driverNetCents(gross),
            status: "DUE",
          },
        });
        await audit(tx, {
          userId: user.id, action: "SETTLEMENT_CREATED", entityType: "Settlement", entityId: settlement.id,
          summary: `Settlement created for ${load.loadNumber} — ${driver.name}`,
          details: { grossCents: settlement.grossCents, advanceCents: settlement.advanceCents, netCents: settlement.netCents },
        });
      }
      break;
    }
    case "INVOICED": {
      if (!load.invoice) {
        const issue = invoiceOpts?.issueDate ?? fromDateInput(todayInCompanyTz());
        const amount = invoiceOpts?.amountCents ?? loadTotalCents(load);
        const invoice = await tx.invoice.create({
          data: {
            number: invoiceOpts?.number || (await nextInvoiceNumber(tx)),
            loadId: load.id,
            customerId: load.customerId,
            issueDate: issue,
            dueDate: addDays(issue, load.customer.paymentTermsDays),
            amountCents: amount,
            balanceCents: amount,
            kind: invoiceOpts?.kind ?? "BROKER",
            recipient: invoiceOpts?.recipient ?? load.customer.name,
          },
        });
        await audit(tx, {
          userId: user.id, action: "INVOICE_CREATED", entityType: "Invoice", entityId: invoice.id,
          summary: `Invoice ${invoice.number} created for ${load.loadNumber}`,
        });
      }
      break;
    }
    case "PAID": {
      if (load.invoice && load.invoice.status !== "PAID") {
        // Record whatever balance is left as one payment so AR history stays complete.
        if (load.invoice.balanceCents > 0) {
          await tx.invoicePayment.create({
            data: { invoiceId: load.invoice.id, date: fromDateInput(todayInCompanyTz()), amountCents: load.invoice.balanceCents, method: "ACH", recordedById: user.id },
          });
        }
        await tx.invoice.update({ where: { id: load.invoice.id }, data: { status: "PAID", balanceCents: 0, paidAt: now } });
        await audit(tx, {
          userId: user.id, action: "INVOICE_PAID", entityType: "Invoice", entityId: load.invoice.id,
          summary: `Invoice ${load.invoice.number} paid`,
        });
      }
      break;
    }
  }

  await audit(tx, {
    userId: user.id,
    action: "LOAD_STATUS_CHANGED",
    entityType: "Load",
    entityId: load.id,
    summary: `${load.loadNumber}: ${LABEL[load.status]} → ${LABEL[to]}`,
    details: { from: load.status, to },
  });

  return { loadNumber: load.loadNumber, from: load.status, to };
}
