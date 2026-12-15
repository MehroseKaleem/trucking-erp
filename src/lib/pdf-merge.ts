import "server-only";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

export type MergeItem = { title: string; data: Uint8Array | Buffer | null; mimeType: string | null };

/** Put several papers (PDFs and photos) into one PDF, in order. Missing files get a placeholder page. */
export async function mergeToPdf(items: MergeItem[], cover?: { title: string; lines: string[] }): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  const font = await out.embedFont(StandardFonts.Helvetica);
  const bold = await out.embedFont(StandardFonts.HelveticaBold);
  if (cover) {
    const p = out.addPage([612, 792]);
    p.drawText(cover.title, { x: 50, y: 730, size: 18, font: bold });
    cover.lines.forEach((l, i) => p.drawText(l.slice(0, 95), { x: 50, y: 700 - i * 16, size: 10, font, color: rgb(0.2, 0.2, 0.2) }));
  }
  for (const it of items) {
    try {
      if (it.data && it.mimeType === "application/pdf") {
        const src = await PDFDocument.load(it.data, { ignoreEncryption: true });
        const pages = await out.copyPages(src, src.getPageIndices());
        pages.forEach((p) => out.addPage(p));
        continue;
      }
      if (it.data && (it.mimeType === "image/png" || it.mimeType === "image/jpeg")) {
        const img = it.mimeType === "image/png" ? await out.embedPng(it.data) : await out.embedJpg(it.data);
        const page = out.addPage([612, 792]);
        const scale = Math.min(532 / img.width, 680 / img.height, 1);
        page.drawText(it.title.slice(0, 90), { x: 40, y: 760, size: 10, font: bold });
        page.drawImage(img, { x: 40, y: 740 - img.height * scale, width: img.width * scale, height: img.height * scale });
        continue;
      }
    } catch {
      /* fall through to placeholder */
    }
    const page = out.addPage([612, 792]);
    page.drawText(it.title.slice(0, 90), { x: 50, y: 730, size: 14, font: bold });
    page.drawText(it.data ? "This file type can't be printed here — open it from the app." : "No file uploaded for this paper.", { x: 50, y: 705, size: 11, font });
  }
  if (out.getPageCount() === 0) out.addPage([612, 792]);
  return out.save();
}
