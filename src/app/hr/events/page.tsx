import type { Metadata } from "next";
import { EventsList } from "@/components/events/events-list";
import { requireRole } from "@/lib/auth/server";
import { listUpcomingEvents } from "@/lib/events/queries";

export const instant = false;

export const metadata: Metadata = {
  title: "Company Events | HR",
};

export default async function HrEventsPage() {
  const profile = await requireRole("hr_manager");
  const result = await listUpcomingEvents({
    role: profile.role,
    includePastHours: 6,
    limit: 80,
  });

  return (
    <EventsList
      title="Company Events"
      description="Upcoming organisation events from Admin. Reminders appear here and in Notifications; alerts fire at the event time."
      events={result.ok ? result.events : []}
      errorMessage={result.ok ? null : result.message}
    />
  );
}
