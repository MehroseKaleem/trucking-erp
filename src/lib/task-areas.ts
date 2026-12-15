// Who gets each kind of expiration task (shared by the server and the Settings screen).
export type AssignArea = "truck" | "trailer" | "driverMedical" | "driverOther" | "company" | "policy" | "maintenance";
export type Assignments = Record<AssignArea, string[]>; // roles ("FLEET") or "user:<id>"; "DRIVER" = the driver themself

export const DEFAULT_ASSIGNMENTS: Assignments = {
  truck: ["FLEET"],
  trailer: ["FLEET"],
  driverMedical: ["DRIVER", "FLEET"],
  driverOther: ["FLEET"],
  company: ["OWNER"],
  policy: ["OWNER"],
  maintenance: ["FLEET"],
};

export const ASSIGN_AREA_LABEL: Record<AssignArea, string> = {
  truck: "Truck papers",
  trailer: "Trailer papers",
  driverMedical: "Driver medical card",
  driverOther: "Other driver papers (CDL, DQ file)",
  company: "Company papers",
  policy: "Insurance policy renewals",
  maintenance: "Maintenance / reefer service due",
};

