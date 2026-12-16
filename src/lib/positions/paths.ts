import type { AppRole, AuthenticatedProfile } from "@/lib/auth/types";
import { getDashboardPath } from "@/lib/auth/types";
import {
  getPositionDefinition,
  isPositionCode,
} from "@/lib/positions/catalog";

/** Home path: position portal when assigned (CEO stays on Admin). Safe for client + server. */
export function getHomePath(profile: AuthenticatedProfile): string {
  if (profile.role === "admin") {
    return getDashboardPath("admin");
  }
  if (isPositionCode(profile.positionCode)) {
    const def = getPositionDefinition(profile.positionCode);
    if (def && def.code !== "founder_ceo") {
      return def.portalPath;
    }
  }
  return getDashboardPath(profile.role);
}

/** Shared module URLs by system role (reuse existing CRM routes). Safe for client + server. */
export function commonModulePaths(role: AppRole) {
  if (role === "hr_manager") {
    return {
      attendance: "/hr/attendance",
      leave: "/hr/leave",
      tasks: "/hr/my-tasks",
      morningPlan: "/hr/my-tasks",
      eod: "/hr/end-of-day-report",
      followups: "/hr/follow-ups",
      communications: "/hr/communications",
      documents: "/hr/policies",
      notifications: "/hr/notifications",
      profile: "/hr/profile",
      staff: "/hr/staff",
      performance: "/hr/performance",
      leads: "/hr/leads/centre",
      courseFinder: "/hr/course-finder",
      reports: "/hr/reports",
      dailyReports: "/hr/daily-work-reports",
      events: "/hr/events",
      training: "/hr/training",
    };
  }
  if (role === "admin") {
    return {
      attendance: "/admin/attendance",
      leave: "/admin/leave",
      tasks: "/admin/tasks",
      morningPlan: "/admin/tasks",
      eod: "/admin/daily-work-reports",
      followups: "/admin/leads/follow-ups",
      communications: "/admin/communications",
      documents: "/admin/information",
      notifications: "/admin/notifications",
      profile: "/admin/profile",
      staff: "/admin/staff",
      performance: "/admin/staff/performance",
      leads: "/admin/leads/centre",
      courseFinder: "/admin/course-finder",
      reports: "/admin/reports",
      dailyReports: "/admin/daily-work-reports",
      events: "/admin/events",
      training: "/admin/training",
    };
  }
  return {
    attendance: "/staff/dashboard?tab=history",
    leave: "/staff/leave",
    tasks: "/staff/task-board",
    morningPlan: "/staff/dashboard?tab=tasks",
    eod: "/staff/end-of-day-report",
    followups: "/staff/follow-ups",
    communications: "/staff/communications",
    documents: "/staff/documents",
    notifications: "/staff/notifications",
    profile: "/staff/profile",
    staff: "/staff/dashboard",
    performance: "/staff/dashboard",
    leads: "/staff/leads/centre",
    courseFinder: "/staff/course-finder",
    reports: "/staff/dashboard",
    dailyReports: "/staff/work-reports",
    events: "/staff/events",
    training: "/staff/training",
  };
}
