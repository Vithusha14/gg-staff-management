import type { Metadata } from "next";
import { CounsellingDirectory } from "@/components/counselling/counselling-directory";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export const metadata: Metadata = { title: "Counselling | Global Guidance" };

export default async function AdminCounsellingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("admin");
  const params = await searchParams;
  const search = (Array.isArray(params.search) ? params.search[0] : params.search ?? "").slice(0, 100);
  return <CounsellingDirectory search={search} />;
}
