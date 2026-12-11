export const WORK_STATUSES = [
  "available",
  "busy",
  "in_meeting",
  "remote",
  "at_vfs",
  "field_visit",
  "lunch",
  "prayer",
  "break",
  "checked_out",
] as const;

export type WorkStatus = (typeof WORK_STATUSES)[number];

export type PresenceResult =
  | { ok: true; message: string; status: WorkStatus; branch: string }
  | { ok: false; message: string };
