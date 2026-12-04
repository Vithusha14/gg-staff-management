import { z } from "zod";

export const ADMISSION_STATUSES = [
  "applied",
  "documents_pending",
  "under_review",
  "accepted",
  "rejected",
  "enrolled",
  "withdrawn",
] as const;

export const admissionSchema = z.object({
  id: z.string().uuid(),
  application_number: z.string(),
  lead_id: z.string().uuid().nullable(),
  student_name: z.string(),
  student_email: z.string().nullable(),
  student_phone: z.string().nullable(),
  program: z.string(),
  status: z.enum(ADMISSION_STATUSES),
  managed_by: z.string().uuid().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type Admission = z.infer<typeof admissionSchema>;

export type AdmissionFormState = {
  status?: "success" | "error";
  message?: string;
};
