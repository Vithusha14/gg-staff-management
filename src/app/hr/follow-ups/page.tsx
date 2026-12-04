import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/server";

export const metadata: Metadata = { title: "Follow-Up History | Global Guidance" };

export default async function HrFollowupsPage({
  searchParams: _searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("hr_manager");
  redirect("/hr/performance");
}
