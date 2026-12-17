import type { Metadata } from "next";
import { NotificationCenter } from "@/components/notifications/notification-center";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Notifications | Global Guidance",
};

export default async function StudentNotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const profile = await requireRole("student");
  const params = await searchParams;
  const parsed = Number.parseInt(params.page ?? "", 10);
  return (
    <NotificationCenter
      userId={profile.id}
      role={profile.role}
      basePath="/student/notifications"
      page={Number.isFinite(parsed) ? Math.max(1, parsed) : 1}
    />
  );
}
