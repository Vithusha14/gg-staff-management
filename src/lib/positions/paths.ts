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
export type ModulePathSubject =
  | AppRole
  | { role: AppRole; positionCode?: string | null };

/**
 * Student Counsellor uses the existing Staff Portal (`/staff/dashboard` and its sidebar)
 * instead of the separate position shell.
 */
export function usesExistingStaffPortal(positionCode: string | null | undefined): boolean {
  return positionCode === "student_counsellor";
}

/** Create Lead is limited to Admin/CEO, HR, Student Counsellor, and Front Desk. */
export function canCreateLead(subject: { role: AppRole; positionCode?: string | null }): boolean {
  if (subject.role === "admin" || subject.role === "hr_manager") return true;
  return subject.positionCode === "student_counsellor" || subject.positionCode === "front_desk";
}

/** Positioned employees (every position except Founder & CEO) share one employee portal flow. */
function usesEmployeePortal(subject: ModulePathSubject): boolean {
  if (typeof subject === "string") return false;
  return (
    subject.role !== "admin" &&
    isPositionCode(subject.positionCode) &&
    subject.positionCode !== "founder_ceo"
  );
}

export function emailPath(subject: ModulePathSubject) {
  return `${commonModulePaths(subject).communications}/email`;
}

export function commonModulePaths(subject: ModulePathSubject) {
  const role = typeof subject === "string" ? subject : subject.role;
  if (role === "hr_manager" && usesEmployeePortal(subject)) {
    // Same employee pages as every other position (attendance → tasks → EOD ...);
    // management-only tools keep their HR routes.
    return {
      ...staffModulePaths(),
      staff: "/hr/staff",
      performance: "/hr/performance",
      leads: "/hr/leads/centre",
      courseFinder: "/hr/course-finder",
      reports: "/hr/reports",
    };
  }
  if (role === "hr_manager") {
    return {
      attendance: "/hr/attendance",
      leave: "/hr/leave",
      tasks: "/hr/my-tasks",
      taskBoard: "/hr/my-tasks",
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
      taskBoard: "/admin/tasks",
      eod: "/admin/daily-work-reports",
      followups: "/admin/leads/follow-ups",
      communications: "/admin/communications",
      documents: "/admin/information",
      notifications: "/admin/notifications",
      profile: "/admin/profile",
      staff: "/admin/staff",
      performance: "/admin/staff/follow-up",
      leads: "/admin/leads/centre",
      courseFinder: "/admin/course-finder",
      reports: "/admin/reports",
      dailyReports: "/admin/daily-work-reports",
      events: "/admin/events",
      training: "/admin/training",
    };
  }
  return staffModulePaths();
}

function staffModulePaths() {
  return {
    attendance: "/staff/dashboard?tab=checkin",
    leave: "/staff/leave",
    tasks: "/staff/task-board",
    taskBoard: "/staff/task-board",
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
