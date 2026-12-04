
import type { Metadata } from "next";
import { LeadRiskCenter } from "@/components/leads/lead-risk-center";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Unassigned Leads | Global Guidance",
};

export default async function AdminLeadRiskPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const profile = await requireRole("admin");
  void profile;

  return <LeadRiskCenter searchParams={await searchParams} />;
}
