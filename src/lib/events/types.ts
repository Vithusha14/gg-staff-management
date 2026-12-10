export type EventAudience = "all" | "staff" | "hr" | "admin";

export type CompanyEvent = {
  id: string;
  title: string;
  description: string | null;
  location: string | null;
  image_path: string | null;
  image_url: string | null;
  starts_at: string;
  ends_at: string | null;
  audience: EventAudience;
  created_by: string | null;
  alert_sent_at: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export const AUDIENCE_LABELS: Record<EventAudience, string> = {
  all: "Everyone",
  staff: "Staff only",
  hr: "HR only",
  admin: "Admin only",
};

export const EVENT_IMAGE_BUCKET = "company-event-images";
