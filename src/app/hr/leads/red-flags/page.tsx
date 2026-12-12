import type { Metadata } from "next";
import { LeadRiskCenter } from "@/components/leads/lead-risk-center";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Red Flags | HR",
};

export default async function HrLeadRiskPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("hr_manager");
  return (
    <LeadRiskCenter
      searchParams={await searchParams}
      role="hr_manager"
      canEdit
    />
  );
}
