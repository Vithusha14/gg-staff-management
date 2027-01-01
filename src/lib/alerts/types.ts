export type PortalAlert = {
  id: string;
  kind: "reminder" | "notification";
  title: string;
  body: string;
  href: string | null;
  label: string;
};

export type PendingAlerts = {
  reminders: PortalAlert[];
  notifications: PortalAlert[];
};
