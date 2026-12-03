import type { Metadata } from "next";
import { LeadDirectory } from "@/components/leads/lead-directory";
import { requireRole } from "@/lib/auth/server";

export const metadata: Metadata = { title: "Lead Monitoring | Global Guidance" };

export default async function HrLeadsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const profile = await requireRole("hr_manager");
  return (
    <LeadDirectory
      basePath="/hr/leads"
      role={profile.role}
      userId={profile.id}
      searchParams={await searchParams}
    />
  );
}
