import type { Metadata } from "next";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { AdminEventsManager } from "@/components/events/admin-events-manager";
import { requireRole } from "@/lib/auth/server";
import { listAllEventsForAdmin } from "@/lib/events/queries";

export const instant = false;

export const metadata: Metadata = {
  title: "Company Events | Admin",
};

export default async function AdminEventsPage() {
  await requireRole("admin");
  const result = await listAllEventsForAdmin();

  return (
    <div className="space-y-4">
      <SectionHeading
        eyebrow="Admin"
        title="Company Events"
        description="Create and manage events. Staff and HR see them in reminders; alerts fire at start time."
      />
      <AdminEventsManager
        initialEvents={result.ok ? result.events : []}
        loadError={result.ok ? null : result.message}
        missingTable={!result.ok && Boolean(result.missingTable)}
      />
    </div>
  );
}
