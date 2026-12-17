/** Client-safe training constants. */
export const TRAINING_CATEGORIES = [
  "onboarding",
  "compliance",
  "product",
  "skills",
  "safety",
  "other",
] as const;

export const TRAINING_STATUSES = ["not_started", "in_progress", "completed"] as const;
