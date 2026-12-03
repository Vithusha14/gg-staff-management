import type { Metadata } from "next";
import { PlaceholderPage } from "@/components/dashboard/placeholder-page";
import { requireRole } from "@/lib/auth/server";

export const metadata: Metadata = { title: "Counselling | Global Guidance" };

export default async function AdminCounsellingPage() {
  await requireRole("admin");
  return (
    <PlaceholderPage
      title="Counselling management"
      description="The database has counselling records, but a complete booking, assignment, and review workflow is not part of this implementation. No sample or fabricated records are shown."
    />
  );
}
