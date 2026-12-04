import { z } from "zod";

export const STAFF_ROLES = ["staff", "hr_manager"] as const;
export const STAFF_EMPLOYMENT_STATUSES = [
  "active",
  "on_leave",
  "inactive",
  "terminated",
] as const;

export const staffProfileSchema = z.object({
  id: z.string().uuid(),
  role: z.enum(STAFF_ROLES),
  first_name: z.string().nullable(),
  last_name: z.string().nullable(),
  work_email: z.string().nullable(),
  phone: z.string().nullable(),
  department: z.string().nullable(),
  job_title: z.string().nullable(),
  employment_status: z.enum(STAFF_EMPLOYMENT_STATUSES),
  hired_on: z.string().nullable(),
  created_at: z.string(),
});

export type StaffProfile = z.infer<typeof staffProfileSchema>;

export type StaffFormState = {
  status?: "success" | "error";
  message?: string;
  temporaryPassword?: string;
  fieldErrors?: Partial<
    Record<
      | "first_name"
      | "last_name"
      | "work_email"
      | "phone"
      | "department"
      | "job_title"
      | "hired_on"
      | "employment_status",
      string
    >
  >;
};

export function getStaffFullName(profile: Pick<StaffProfile, "first_name" | "last_name">) {
  return (
    [profile.first_name, profile.last_name]
      .filter((name): name is string => Boolean(name?.trim()))
      .join(" ") || "Unnamed team member"
  );
}
