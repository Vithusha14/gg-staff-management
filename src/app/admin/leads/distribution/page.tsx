import type { Metadata } from "next";
import { LeadDirectory } from "@/components/leads/lead-directory";
import { requireRole } from "@/lib/auth/server";

export const metadata: Metadata = { title: "Lead Distribution | Global Guidance" };

export default async function LeadDistributionPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const profile = await requireRole("admin");
  return (
    <LeadDirectory
      basePath="/admin/leads/distribution"
      role={profile.role}
      userId={profile.id}
      searchParams={await searchParams}
      assignedOnly
      detailBasePath="/admin/leads"
    />
  );
}
