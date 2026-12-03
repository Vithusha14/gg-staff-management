import type { Metadata } from "next";
import { LeadDirectory } from "@/components/leads/lead-directory";
import { requireRole } from "@/lib/auth/server";

export const metadata: Metadata = { title: "Lead Centre | Global Guidance" };

export default async function AdminLeadsPage({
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
