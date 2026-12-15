import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getChecks } from "@/lib/checks";
import { buildReview } from "@/lib/paper-review";
import { ReviewView } from "./review-view";

export const metadata = { title: "Check paper · Trucking ERP" };

export default async function ReviewPage({ searchParams }: { searchParams: Promise<{ type?: string; id?: string; doc?: string; n?: string }> }) {
  await requireUser("checks:view");
  const sp = await searchParams;
  if (!sp.type || !sp.id) notFound();
  const [review, checks, trucks] = await Promise.all([buildReview(sp.type, sp.id, sp.doc), getChecks(), db.truck.findMany({ orderBy: { unitNumber: "asc" }, select: { id: true, unitNumber: true } })]);
  if (!review) notFound();
  // Next / Previous move through the Needs checking list without closing the screen.
  const queue = checks.filter((c) => c.review).map((c) => `/checks/review?type=${c.review!.recordType}&id=${c.review!.recordId}${c.review!.documentId ? `&doc=${c.review!.documentId}` : ""}`);
  const n = Number(sp.n ?? -1);
  const withN = (href: string, i: number) => `${href}&n=${i}`;
  return (
    <ReviewView
      review={review}
      trucks={trucks}
      prev={n > 0 ? withN(queue[n - 1], n - 1) : null}
      next={n >= 0 && n + 1 < queue.length ? withN(queue[n + 1], n + 1) : null}
      position={n >= 0 ? `${n + 1} of ${queue.length}` : null}
    />
  );
}
