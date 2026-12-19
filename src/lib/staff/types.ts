import { z } from "zod";
import { POSITION_CODES } from "@/lib/positions/catalog";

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
  username: z.string().nullable().optional(),
  work_email: z.string().nullable(),
  phone: z.string().nullable(),
  address: z.string().nullable().optional(),
  avatar_path: z.string().nullable().optional(),
  department: z.string().nullable(),
  job_title: z.string().nullable(),
  // Unknown / legacy codes soften to null so one bad row cannot blank the directory
  position_code: z
    .union([z.enum(POSITION_CODES), z.null(), z.literal(""), z.string()])
    .optional()
    .nullable()
    .transform((v) => {
      if (v == null || v === "") return null;
      return (POSITION_CODES as readonly string[]).includes(v)
        ? (v as (typeof POSITION_CODES)[number])
        : null;
    }),
  employment_status: z.enum(STAFF_EMPLOYMENT_STATUSES),
  hired_on: z.string().nullable(),
  created_at: z.string(),
});

export type StaffProfile = z.infer<typeof staffProfileSchema>;

export type StaffFormState = {
  status?: "success" | "error";
  message?: string;
  temporaryPassword?: string;
  createdUsername?: string;
  fieldErrors?: Partial<
    Record<
      | "first_name"
      | "last_name"
      | "username"
      | "password"
      | "temporary_password"
      | "work_email"
      | "phone"
      | "address"
      | "department"
      | "job_title"
      | "position_code"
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
