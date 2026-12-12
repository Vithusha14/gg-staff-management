export function renderEmailTemplate(
  template: string,
  vars: {
    lead_name?: string | null;
    staff_name?: string | null;
    lead_email?: string | null;
  },
) {
  return template
    .replaceAll("{{lead_name}}", vars.lead_name?.trim() || "Student")
    .replaceAll("{{staff_name}}", vars.staff_name?.trim() || "Global Guidance")
    .replaceAll("{{lead_email}}", vars.lead_email?.trim() || "");
}
