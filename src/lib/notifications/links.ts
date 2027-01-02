import type { AppRole } from "@/lib/auth/types";
import type { NotificationItem } from "@/lib/notifications/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function notificationKind(type: string) {
  return type.split(":")[0] ?? type;
}

export function isTaskMention(type: string) {
  return notificationKind(type) === "task_mention";
}

export function notificationTypeLabel(type: string) {
  return notificationKind(type).replace(/_/g, " ");
}

export function notificationTitle(notification: NotificationItem) {
  if (!notification.notification_type.startsWith("gg_connect_call")) return notification.title;
  const match = /^(.*) is calling · (audio|video)$/.exec(notification.title);
  if (match) return `Incoming ${match[2]} call from ${match[1]}`;
  const meeting = /^(.*) invited you to a meeting$/.exec(notification.title);
  return meeting ? `Incoming meeting from ${meeting[1]}` : notification.title;
}

export function passwordRequestListPath() {
  return "/admin/staff/password-requests";
}

export function passwordRequestDetailPath(requestId: string) {
  return `/admin/staff/password-requests/${requestId}`;
}

export function getNotificationHref(
  notification: NotificationItem,
  role: AppRole,
  requestIdsByEmployee: Map<string, string>,
  taskId?: string | null,
): { href: string; label: string } | null {
  const [kind, channelId] = notification.notification_type.split(":");
  if (kind.startsWith("gg_connect_")) {
    const href = channelId && UUID.test(channelId)
      ? `/workspace/team-chat?channel=${channelId}`
      : "/workspace/team-chat";
    return { href, label: "Open in GG Connect" };
  }

  if (notification.notification_type === "admin_calendar_reminder") {
    if (role === "admin") return { href: "/admin/planner", label: "Open calendar" };
    return null;
  }

  if (notification.notification_type === "eod_report_reminder") {
    if (role === "staff") return { href: "/staff/end-of-day-report", label: "Open end of day report" };
    if (role === "hr_manager") return { href: "/hr/end-of-day-report", label: "Open end of day report" };
    return null;
  }

  if (notification.notification_type === "lead_followup_due") {
    if (role === "staff") return { href: "/staff/reminders", label: "Open reminders" };
    if (role === "hr_manager") return { href: "/hr/notifications", label: "Open notifications" };
    if (role === "admin") return { href: "/admin/notifications", label: "Open notifications" };
    return null;
  }

  if (notification.notification_type === "company_event") {
    if (role === "admin") return { href: "/admin/events", label: "Open events" };
    if (role === "hr_manager") return { href: "/hr/events", label: "Open events" };
    if (role === "staff") return { href: "/staff/events", label: "Open events" };
    return null;
  }

  if (notification.notification_type === "leave_request") {
    if (role === "admin") return { href: "/admin/leave", label: "Open leave management" };
    if (role === "hr_manager") return { href: "/hr/leave", label: "Open leave review" };
    if (role === "staff") return { href: "/staff/leave", label: "Open my leave" };
    return null;
  }

  if (notification.notification_type.startsWith("task_")) {
    const taskQuery = taskId && UUID.test(taskId) ? `?task=${taskId}` : "";
    if (role === "admin") return { href: "/admin/tasks", label: "Open tasks" };
    if (role === "hr_manager") {
      return { href: `/hr/my-tasks${taskQuery}`, label: taskQuery ? "Open task" : "Open my tasks" };
    }
    if (role === "staff") {
      return { href: `/staff/task-board${taskQuery}`, label: taskQuery ? "Open task" : "Open task board" };
    }
    return null;
  }

  if (notification.notification_type !== "password_change_request") {
    return null;
  }

  if (role === "admin" && notification.title === "Password change request") {
    const requestId = notification.created_by
      ? requestIdsByEmployee.get(notification.created_by)
      : null;
    return {
      href: requestId ? passwordRequestDetailPath(requestId) : passwordRequestListPath(),
      label: "Open request and set password",
    };
  }

  if (role === "staff") {
    return { href: "/staff/profile", label: "View request status" };
  }
  if (role === "hr_manager") {
    return { href: "/hr/profile", label: "View request status" };
  }

  return null;
}
