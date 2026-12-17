import type { Metadata } from "next";
import { LeadManagementPage } from "@/components/leads/lead-management-page";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export const metadata: Metadata = { title: "Lead Management | Global Guidance" };

export default async function AdminLeadsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("admin");
  return <LeadManagementPage searchParams={await searchParams} />;
}
