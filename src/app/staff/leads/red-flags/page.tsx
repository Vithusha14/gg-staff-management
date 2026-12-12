import type { Metadata } from "next";
import { LeadRiskCenter } from "@/components/leads/lead-risk-center";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Red Flags | Staff",
};

export default async function StaffLeadRiskPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("staff");
  return (
    <LeadRiskCenter
      searchParams={await searchParams}
      role="staff"
      canEdit={false}
    />
  );
}
