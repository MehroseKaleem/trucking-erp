import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { PrintDoc } from "../../doc";

export const metadata = { title: "Letter" };

export default async function LetterPrint({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("letters:manage");
  const { id } = await params;
  const l = await db.letter.findUnique({ where: { id } });
  if (!l) notFound();
  return (
    <PrintDoc title="" number="" auto={false}>
      <div className="mt-8 font-serif text-[15px] leading-relaxed whitespace-pre-wrap text-slate-900">{l.body}</div>
    </PrintDoc>
  );
}
