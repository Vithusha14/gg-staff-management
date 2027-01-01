import { NextResponse } from "next/server";
import { getCurrentProfile } from "@/lib/auth/server";
import { getNotificationHref, isTaskMention, notificationTitle, notificationTypeLabel } from "@/lib/notifications/links";
import type { RecentNotifications } from "@/lib/notifications/recent";
import { getNotifications } from "@/lib/notifications/server";
import { resolveTaskTargetsForUser } from "@/lib/notifications/task-target";
import { loadLatestPasswordRequestIds } from "@/lib/password-requests/server";

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET() {
  const current = await getCurrentProfile();
  if (current.status !== "authenticated") return json({ error: "Sign in again." }, 401);
  const { profile } = current;
  if (profile.mustChangePassword) return json({ error: "Change your password first." }, 403);

  const result = await getNotifications(profile.id, 1, 5);
  if (!result.ok) return json({ error: "Notifications could not be loaded." }, 502);

  const requestIds =
    profile.role === "admin"
      ? await loadLatestPasswordRequestIds(
          result.notifications
            .filter((item) => item.notification_type === "password_change_request")
            .map((item) => item.created_by)
            .filter((id): id is string => Boolean(id)),
        )
      : new Map<string, string>();

  const taskTargets = await resolveTaskTargetsForUser(profile.id, result.notifications);
  const body: RecentNotifications = {
    unread: result.unread,
    total: result.count,
    items: result.notifications.map((item) => ({
      id: item.id,
      title: notificationTitle(item),
      body: item.body.slice(0, 240),
      type: notificationTypeLabel(item.notification_type),
      createdAt: item.created_at,
      unread: !item.read_at,
      href: getNotificationHref(item, profile.role, requestIds, taskTargets.get(item.id))?.href ?? null,
      mention: isTaskMention(item.notification_type),
    })),
  };
  return json(body);
}
