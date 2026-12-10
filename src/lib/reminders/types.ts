export type DueAlert = {
  kind: "company_event" | "lead_followup";
  sourceId: string;
  title: string;
  body: string;
  at: string;
};
