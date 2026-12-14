import type { AppRole } from "@/lib/auth/types";

type RoleConfig = {
  label: string;
  dashboardPath: string;
  leadManagement: boolean;
  leadDistribution: boolean;
};

export const ROLE_CONFIG = {
  admin: {
    label: "Admin",
    dashboardPath: "/admin/dashboard",
    leadManagement: true,
    leadDistribution: true,
  },
  hr_manager: {
    label: "HR Manager",
    dashboardPath: "/hr/dashboard",
    leadManagement: true,
    leadDistribution: true,
  },
  staff: {
    label: "Staff",
    dashboardPath: "/staff/dashboard",
    leadManagement: false,
    leadDistribution: false,
  },
  student: {
    label: "Student",
    dashboardPath: "/student/dashboard",
    leadManagement: false,
    leadDistribution: false,
  },
} satisfies Record<AppRole, RoleConfig>;

export function getRoleLabel(role: AppRole) {
  return ROLE_CONFIG[role].label;
}
