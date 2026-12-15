import "server-only";
import path from "node:path";
import { DOC_MAX_BYTES } from "./catalog";

// Compliance document files are validated here and stored in the database (Document.fileData),
// so they work on serverless hosts like Vercel where the disk is not persistent.

const SIGNATURES: { mime: string; ext: string; test: (b: Buffer) => boolean }[] = [
  { mime: "application/pdf", ext: "pdf", test: (b) => b.subarray(0, 5).toString("latin1") === "%PDF-" },
  { mime: "image/png", ext: "png", test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: "image/jpeg", ext: "jpg", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: "image/webp", ext: "webp", test: (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP" },
];

export class FileRejected extends Error {}

/** Validate an upload by its content (not the client-supplied type). */
export async function readUploadedFile(file: File): Promise<{ data: Buffer; fileName: string; fileSize: number; mimeType: string }> {
  if (file.size === 0) throw new FileRejected("The file is empty.");
  if (file.size > DOC_MAX_BYTES) throw new FileRejected(`Files must be ${DOC_MAX_BYTES / 1024 / 1024} MB or smaller.`);
  const data = Buffer.from(await file.arrayBuffer());
  const kind = SIGNATURES.find((s) => s.test(data));
  if (!kind) throw new FileRejected("Only PDF, PNG, JPEG or WebP files can be uploaded.");
  const fileName = path.basename(file.name).replace(/[^\w.\- ()]/g, "_").slice(0, 120) || `document.${kind.ext}`;
  return { data, fileName, fileSize: data.length, mimeType: kind.mime };
}
