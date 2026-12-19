import type { AppRole } from "@/lib/auth/types";
import type { NotificationItem } from "@/lib/notifications/server";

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
): { href: string; label: string } | null {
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
