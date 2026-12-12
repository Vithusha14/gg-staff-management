import type { Metadata } from "next";
import { LeadRiskCenter } from "@/components/leads/lead-risk-center";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Red Flags | Global Guidance",
};

export default async function AdminLeadRiskPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("admin");

  return <LeadRiskCenter searchParams={await searchParams} role="admin" canEdit />;
}