import { ROLE_CONFIG } from "@/lib/auth/roles.config";

export const APP_ROLES = ["admin", "hr_manager", "staff", "student"] as const;

export type AppRole = (typeof APP_ROLES)[number];

export const EMPLOYMENT_STATUSES = [
  "active",
  "on_leave",
  "inactive",
  "terminated",
] as const;

export type EmploymentStatus = (typeof EMPLOYMENT_STATUSES)[number];

export type AuthenticatedProfile = {
  id: string;
  email: string | null;
  fullName: string;
  jobTitle: string | null;
  /** Company position catalog code (separate from system role). */
  positionCode: string | null;
  role: AppRole;
  employmentStatus: EmploymentStatus;
  mustChangePassword: boolean;
};

export type CurrentProfileResult =
  | { status: "authenticated"; profile: AuthenticatedProfile }
  | { status: "unauthenticated" }
  | { status: "unavailable"; reason: "missing" | "ineligible" | "invalid" }
  | { status: "error"; reason: "auth" | "profile" };

export type LoginActionState = {
  message?: string;
  fieldErrors?: {
    /** Username or email identifier */
    email?: string;
    password?: string;
    role?: string;
  };
};

export type StudentSignupActionState = {
  message?: string;
  status?: "success" | "error";
  fieldErrors?: {
    first_name?: string;
    last_name?: string;
    email?: string;
    phone?: string;
    course_interest?: string;
    destination?: string;
    password?: string;
    confirm_password?: string;
  };
};

export type PasswordActionState = {
  message?: string;
  status?: "success" | "error";
  fieldErrors?: {
    email?: string;
    password?: string;
    confirmPassword?: string;
  };
};

export type LogoutActionState = {
  message?: string;
};

export function getDashboardPath(role: AppRole): string {
  return ROLE_CONFIG[role].dashboardPath;
}
