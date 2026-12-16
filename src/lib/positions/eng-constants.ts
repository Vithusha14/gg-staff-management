/** Client-safe Engineering portal constants (no server imports). */

export const ENG_ATTACHMENT_BUCKET = "eng-attachments";
export const ENG_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
export const ENG_ATTACHMENT_MIME_TYPES: string[] = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "application/pdf",
  "text/plain",
  "application/json",
  "text/csv",
  "application/zip",
];

export const ENG_PROJECT_STAGES = [
  "planning",
  "development",
  "code_review",
  "testing",
  "staging",
  "production",
  "maintenance",
] as const;

export const ENG_ISSUE_STAGES = [
  "backlog",
  "in_development",
  "code_review",
  "testing",
  "staging",
  "released",
] as const;

export const ENG_ISSUE_STATUSES = [
  "open",
  "in_progress",
  "in_review",
  "blocked",
  "done",
  "cancelled",
] as const;

export const ENG_DOC_CATEGORIES = [
  "guide",
  "setup",
  "architecture",
  "database",
  "api",
  "deployment",
  "runbook",
  "troubleshooting",
  "bug_fix",
  "release_notes",
  "requirements",
  "changelog",
  "other",
] as const;

export function humanize(value: string | null | undefined) {
  return String(value ?? "").replace(/_/g, " ");
}
