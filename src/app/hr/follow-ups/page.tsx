import type { Metadata } from "next";
import { FollowupFeed } from "@/components/leads/followup-feed";
import { requireRole } from "@/lib/auth/server";

export const metadata: Metadata = { title: "Follow-Up History | Global Guidance" };

export default async function HrFollowupsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("hr_manager");
  return (
    <FollowupFeed
      rolePrefix="hr"
      searchParams={await searchParams}
    />
  );
}
