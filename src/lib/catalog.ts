// Fixed pick-lists shared by forms (client) and validation (server).

export const SERVICE_TYPES = [
  "PM Service", "DOT Inspection", "Brakes", "Tires", "Engine", "Transmission", "Electrical", "Reefer Unit", "Body / Trailer", "Other",
] as const;

/** Extra pay on a load. The load's total = rate + these; the driver gets their % of the total. */
export const CHARGE_TYPES = { DETENTION: "Detention", LAYOVER: "Layover", LUMPER: "Lumper", TONU: "TONU (truck ordered, not used)", EXTRA_STOP: "Extra stop", OTHER: "Other" } as const;

/** Document categories now live in Settings → Lists (DOC_CATEGORY). */
export const DOC_ENTITY_TYPES = ["Company", "Driver", "Truck", "Trailer", "Load", "InsurancePolicy", "Dispatcher", "TeamMember", "PayStatement", "Owner", "Application"] as const;

export const ENTITY_LABEL: Record<string, string> = {
  Company: "Company", Driver: "Driver", Truck: "Truck", Trailer: "Trailer", Load: "Load", InsurancePolicy: "Insurance policy",
  Dispatcher: "Dispatcher", TeamMember: "Team member", PayStatement: "Pay statement", Owner: "Owner", Application: "Driver application",
};

/** Who sees which papers. Dispatcher: truck & trailer papers. Accountant: insurance, IFTA, UCR, lease. Fleet & Owner: everything. */
export const ACCOUNTANT_DOC_CATEGORIES = ["Insurance", "IFTA", "UCR", "Lease Agreement", "Fuel Statement", "Factoring Statement", "Broker Payment", "Rate Confirmation", "Settlement Attachment"];

export const POLICY_TYPES = {
  LIABILITY: "Liability", CARGO: "Cargo", PHYSICAL_DAMAGE: "Physical damage", NON_TRUCKING: "Non-trucking / bobtail", OCC_ACC: "Occupational accident", OTHER: "Other",
} as const;

export const ADVANCE_METHODS = ["Cash", "Zelle", "Comchek", "EFS", "Other"] as const;

/** Uploads accepted for compliance documents. */
export const DOC_MAX_BYTES = 4 * 1024 * 1024; // Vercel caps request bodies at 4.5 MB
export const DOC_MIME_TYPES = ["application/pdf", "image/png", "image/jpeg", "image/webp"] as const;
