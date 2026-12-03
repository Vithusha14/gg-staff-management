import { z } from "zod";

export const counsellingRecordSchema = z.object({
  id: z.string().uuid(),
  lead_id: z.string().uuid().nullable(),
  admission_id: z.string().uuid().nullable(),
  counsellor_id: z.string().uuid().nullable(),
  created_by: z.string().uuid(),
  session_at: z.string(),
  duration_minutes: z.number().int().nullable(),
  summary: z.string(),
  outcome: z.string().nullable(),
  private_notes: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type CounsellingRecord = z.infer<typeof counsellingRecordSchema>;

export type CounsellingFormState = {
  status?: "success" | "error";
  message?: string;
};
