import type { Metadata } from "next";
import { EventsList } from "@/components/events/events-list";
import { requireEmployee } from "@/lib/auth/server";
import { listUpcomingEvents } from "@/lib/events/queries";

export const instant = false;

export const metadata: Metadata = {
  title: "Company Events | Staff",
};

export default async function StaffEventsPage() {
  const profile = await requireEmployee();
  const result = await listUpcomingEvents({
    role: profile.role,
    includePastHours: 6,
    limit: 80,
  });

  return (
    <EventsList
      title="Company Events"
      description="Upcoming events published by Admin. You will get an in-app and phone-style alert at the scheduled time."
      events={result.ok ? result.events : []}
      errorMessage={result.ok ? null : result.message}
    />
  );
}
