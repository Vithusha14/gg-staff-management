import type { Metadata } from "next";
import { PlaceholderPage } from "@/components/dashboard/placeholder-page";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export const metadata: Metadata = { title: "University Follow-Ups | Global Guidance" };

export default async function UniversityFollowupsPage() {
  await requireRole("admin");
  return (
    <PlaceholderPage
      title="University follow-ups"
      description="The current database schema has lead follow-up records but no university follow-up entity or workflow. This section is intentionally not connected to invented fields."
    />
  );
}
