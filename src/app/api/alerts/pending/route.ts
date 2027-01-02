import { NextResponse } from "next/server";
import { getCurrentProfile } from "@/lib/auth/server";
import type { AppRole } from "@/lib/auth/types";
import type { PendingAlerts, PortalAlert } from "@/lib/alerts/types";
import { getNotificationHref, notificationTitle, notificationTypeLabel } from "@/lib/notifications/links";
import { getNotifications } from "@/lib/notifications/server";
import { resolveTaskTargetsForUser } from "@/lib/notifications/task-target";
import { loadLatestPasswordRequestIds } from "@/lib/password-requests/server";
import { dispatchDueReminders } from "@/lib/reminders/dispatch";
import { eodReportHref } from "@/lib/reminders/eod-report";

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

function notificationsPath(role: AppRole) {
  if (role === "admin") return "/admin/notifications";
  if (role === "hr_manager") return "/hr/notifications";
  if (role === "student") return "/student/notifications";
  return "/staff/notifications";
}

function reminderHref(kind: string, role: AppRole) {
  if (kind === "lead_followup") return role === "staff" ? "/staff/reminders" : notificationsPath(role);
  if (kind === "admin_calendar") return "/admin/planner";
  if (kind === "eod_report") return eodReportHref(role);
  if (role === "admin") return "/admin/events";
  if (role === "hr_manager") return "/hr/events";
  return "/staff/events";
}

export async function GET() {
  const current = await getCurrentProfile();
  if (current.status !== "authenticated") return json({ error: "Sign in again." }, 401);
  const { profile } = current;
  if (profile.mustChangePassword) return json({ error: "Change your password first." }, 403);

  const reminders: PortalAlert[] = [];
  if (profile.role === "staff" || profile.role === "hr_manager" || profile.role === "admin") {
    const due = await dispatchDueReminders({ userId: profile.id, role: profile.role });
    if (due.ok) {
      for (const alert of due.dueForUser) {
        reminders.push({
          id: `reminder:${alert.kind}:${alert.sourceId}:${alert.at}`,
          kind: "reminder",
          title: alert.title,
          body: alert.body,
          href: reminderHref(alert.kind, profile.role),
          label:
            alert.kind === "lead_followup"
              ? "Lead follow-up"
              : alert.kind === "admin_calendar"
                ? "Calendar reminder"
                : alert.kind === "eod_report"
                  ? "End of day report"
                  : "Company event",
        });
      }
    }
  }

  const result = await getNotifications(profile.id, 1, 8);
  const notifications: PortalAlert[] = [];
  if (result.ok) {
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
    for (const item of result.notifications) {
      if (item.read_at) continue;
      if (item.notification_type.startsWith("gg_connect_call")) continue;
      if (item.notification_type === "eod_report_reminder") continue;
      const href =
        getNotificationHref(item, profile.role, requestIds, taskTargets.get(item.id))?.href ??
        notificationsPath(profile.role);
      notifications.push({
        id: `notification:${item.id}`,
        kind: "notification",
        title: notificationTitle(item),
        body: item.body.slice(0, 240),
        href,
        label: notificationTypeLabel(item.notification_type),
      });
    }
  }

  const body: PendingAlerts = { reminders, notifications };
  return json(body);
}
