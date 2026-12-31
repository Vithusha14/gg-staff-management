export type DueAlert = {
  kind: "company_event" | "lead_followup" | "admin_calendar";
  sourceId: string;
  title: string;
  body: string;
  at: string;
};
