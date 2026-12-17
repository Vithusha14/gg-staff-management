import type { Metadata } from "next";
import { FollowupFeed } from "@/components/leads/followup-feed";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export const metadata: Metadata = { title: "Lead Follow-Ups | Global Guidance" };

export default async function AdminLeadFollowupsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("admin");
  return (
    <FollowupFeed
      rolePrefix="admin"
      searchParams={await searchParams}
    />
  );
}
