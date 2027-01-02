export type DueAlert = {
  kind: "company_event" | "lead_followup" | "admin_calendar" | "eod_report";
  sourceId: string;
  title: string;
  body: string;
  at: string;
};
