import type { LoadStatus } from "@prisma/client";

/** Client copy of the next pipeline step (mirrors NEXT_STEP in lib/load-workflow). */
export const NEXT_STEP_CLIENT: Partial<Record<LoadStatus, LoadStatus>> = {
  BOOKED: "AT_PICKUP",
  AT_PICKUP: "IN_TRANSIT",
  IN_TRANSIT: "DELIVERED",
  DELIVERED: "INVOICED",
  INVOICED: "PAID",
};
