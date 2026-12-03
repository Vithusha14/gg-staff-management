import type { Metadata } from "next";
import { FollowupFeed } from "@/components/leads/followup-feed";
import { requireRole } from "@/lib/auth/server";

export const metadata: Metadata = { title: "My Follow-Ups | Global Guidance" };

export default async function StaffFollowupsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("staff");
  return (
    <FollowupFeed
      rolePrefix="staff"
      searchParams={await searchParams}
    />
  );
}
