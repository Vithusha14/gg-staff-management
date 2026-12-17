import type { Metadata } from "next";
import { LeadDirectory } from "@/components/leads/lead-directory";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export const metadata: Metadata = { title: "HR Lead Monitoring | Global Guidance" };

export default async function AdminHrLeadsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const profile = await requireRole("admin");
  return (
    <LeadDirectory
      basePath="/admin/leads"
      role={profile.role}
      userId={profile.id}
      searchParams={await searchParams}
    />
  );
}
