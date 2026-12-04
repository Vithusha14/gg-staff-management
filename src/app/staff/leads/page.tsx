import type { Metadata } from "next";
import { LeadDirectory } from "@/components/leads/lead-directory";
import { requireRole } from "@/lib/auth/server";

export const metadata: Metadata = { title: "My Leads | Global Guidance" };

export default async function StaffLeadsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const profile = await requireRole("staff");
  return (
    <LeadDirectory
      basePath="/staff/leads"
      role={profile.role}
      userId={profile.id}
      searchParams={await searchParams}
    />
  );
}
