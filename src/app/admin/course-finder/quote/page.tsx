import type { Metadata } from "next";
import { QuotationDocument } from "@/components/courses/quotation-document";
import { getQuotationAction } from "@/app/course-finder-actions";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export const metadata: Metadata = { title: "Programme Quotation | Global Guidance" };

export default async function AdminQuotePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const profile = await requireRole("admin");
  const params = await searchParams;
  const id = typeof params.id === "string" ? params.id : "";
  if (!id) {
    return <p className="p-6 text-sm text-rose-600">Missing quotation id.</p>;
  }
  const res = await getQuotationAction(id);
  if (!res.ok) {
    return <p className="p-6 text-sm text-rose-600">{res.message}</p>;
  }
  return (
    <QuotationDocument
      quotation={res.row}
      preparedByName={profile.fullName}
      backHref="/admin/course-finder"
    />
  );
}
