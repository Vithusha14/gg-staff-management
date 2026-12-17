import type { Metadata } from "next";
import { LeadDirectory } from "@/components/leads/lead-directory";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export const metadata: Metadata = { title: "Unassigned Leads | Global Guidance" };

export default async function UnassignedLeadsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const profile = await requireRole("admin");
  return (
    <LeadDirectory
      basePath="/admin/leads/unassigned"
      role={profile.role}
      userId={profile.id}
      searchParams={await searchParams}
      unassignedOnly
      detailBasePath="/admin/leads"
    />
  );
}
