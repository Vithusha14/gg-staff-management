import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export const metadata: Metadata = { title: "Lead Monitoring | Global Guidance" };

export default async function HrLeadsPage({
  searchParams: _searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("hr_manager");
  redirect("/hr/leads/centre");
}
