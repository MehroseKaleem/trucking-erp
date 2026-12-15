// Fixed pick-lists shared by forms (client) and validation (server).

export const SERVICE_TYPES = [
  "PM Service", "DOT Inspection", "Brakes", "Tires", "Engine", "Transmission", "Electrical", "Reefer Unit", "Body / Trailer", "Other",
] as const;

export const DOC_CATEGORIES = [
  "Operating Authority", "Insurance", "BOC-3", "UCR", "IFTA", "IRP / Cab Card", "Drug & Alcohol Program",
  "CDL", "Medical Card", "MVR", "Annual Review", "Registration", "Annual Inspection", "Lease Agreement", "Other",
] as const;

export const DOC_ENTITY_TYPES = ["Company", "Driver", "Truck", "Trailer"] as const;

/** Uploads accepted for compliance documents. */
export const DOC_MAX_BYTES = 4 * 1024 * 1024; // Vercel caps request bodies at 4.5 MB
export const DOC_MIME_TYPES = ["application/pdf", "image/png", "image/jpeg", "image/webp"] as const;
