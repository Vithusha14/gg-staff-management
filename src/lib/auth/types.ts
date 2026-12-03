export const APP_ROLES = ["admin", "hr_manager", "staff"] as const;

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
    email?: string;
    password?: string;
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
  switch (role) {
    case "admin":
      return "/admin/dashboard";
    case "hr_manager":
      return "/hr/dashboard";
    case "staff":
      return "/staff/dashboard";
  }
}
