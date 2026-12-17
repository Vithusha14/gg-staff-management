export const POSITION_CODES = [
  "founder_ceo",
  "coo",
  "head_bd_visa",
  "head_admissions_hr",
  "admissions_executive",
  "student_counsellor",
  "jr_counsellor_tiktok",
  "bd_executive",
  "marketing_social_lead",
  "comms_coordinator",
  "front_desk",
  "software_engineer",
] as const;

export type PositionCode = (typeof POSITION_CODES)[number];

export type PositionDefinition = {
  code: PositionCode;
  name: string;
  department: string;
  reportsTo: PositionCode | null;
  defaultSystemRole: "admin" | "hr_manager" | "staff";
  /** Future dedicated portal home. CEO stays on Admin. */
  portalPath: string;
  description: string;
};

export const POSITION_CATALOG: readonly PositionDefinition[] = [
  {
    code: "founder_ceo",
    name: "Founder & CEO",
    department: "Executive",
    reportsTo: null,
    defaultSystemRole: "admin",
    portalPath: "/admin/dashboard",
    description: "Existing Admin Portal with Super Admin access.",
  },
  {
    code: "coo",
    name: "Chief Operating Officer (COO)",
    department: "Executive",
    reportsTo: "founder_ceo",
    defaultSystemRole: "hr_manager",
    portalPath: "/portal/coo",
    description: "Daily operations and authorized management oversight.",
  },
  {
    code: "head_bd_visa",
    name: "Head of BD & Visa",
    department: "BD & Visa",
    reportsTo: "founder_ceo",
    defaultSystemRole: "hr_manager",
    portalPath: "/portal/bd-visa",
    description: "Partners, visa processing and BD performance.",
  },
  {
    code: "head_admissions_hr",
    name: "Head of Admissions / HR",
    department: "Admissions / Admin-HR",
    reportsTo: "founder_ceo",
    defaultSystemRole: "hr_manager",
    portalPath: "/portal/admissions-hr",
    description: "Admissions oversight and HR management.",
  },
  {
    code: "admissions_executive",
    name: "Admissions Executive / Senior Admin Executive",
    department: "Admissions",
    reportsTo: "head_admissions_hr",
    defaultSystemRole: "staff",
    portalPath: "/portal/admissions-executive",
    description: "Application processing and offer tracking.",
  },
  {
    code: "student_counsellor",
    name: "Student Counsellor",
    department: "Admissions",
    reportsTo: "head_admissions_hr",
    defaultSystemRole: "staff",
    portalPath: "/staff/dashboard",
    description: "Existing Staff Portal: leads, flags, communication, tasks and follow-ups.",
  },
  {
    code: "jr_counsellor_tiktok",
    name: "Jr. Counsellor & TikTok Specialist",
    department: "Admissions & Marketing",
    reportsTo: "head_admissions_hr",
    defaultSystemRole: "staff",
    portalPath: "/portal/jr-counsellor",
    description: "Junior counselling plus content production.",
  },
  {
    code: "bd_executive",
    name: "BD Executive",
    department: "BD & Visa",
    reportsTo: "head_bd_visa",
    defaultSystemRole: "staff",
    portalPath: "/portal/bd-executive",
    description: "Partner/student leads and field visits.",
  },
  {
    code: "marketing_social_lead",
    name: "Marketing / Graphic Designer & Social Lead",
    department: "Marketing",
    reportsTo: "coo",
    defaultSystemRole: "staff",
    portalPath: "/portal/marketing",
    description: "Content, campaigns and social lead generation.",
  },
  {
    code: "comms_coordinator",
    name: "Communications & Executive Coordinator",
    department: "Admin/HR",
    reportsTo: "head_admissions_hr",
    defaultSystemRole: "staff",
    portalPath: "/portal/comms-coordinator",
    description: "Email governance and document control.",
  },
  {
    code: "front_desk",
    name: "Front Desk / Receptionist",
    department: "Operations",
    reportsTo: "head_admissions_hr",
    defaultSystemRole: "staff",
    portalPath: "/portal/front-desk",
    description: "Visitors, appointments and walk-ins.",
  },
  {
    code: "software_engineer",
    name: "Software Engineer",
    department: "Engineering / IT",
    reportsTo: "founder_ceo",
    defaultSystemRole: "staff",
    portalPath: "/portal/software-engineer",
    description: "CRM development and system monitoring.",
  },
] as const;

export const PERMISSION_MODULE_KEYS = [
  "common.attendance",
  "common.tasks",
  "common.eod",
  "common.leave",
  "common.comms",
  "common.documents",
  "common.notifications",
  "common.profile",
  "common.followups",
  "common.training",
  "leads.centre",
  "leads.course_finder",
  "admin.dashboard",
  "admin.users",
  "admin.positions",
  "admin.approvals",
  "admin.finance",
  "admin.payroll",
  "admin.commission",
  "admin.audit",
  "coo.operations",
  "bd.visa",
  "bd.partners",
  "admissions.applications",
  "hr.employees",
  "marketing.content",
  "front_desk.visitors",
  "engineering.workspace",
] as const;

export type PermissionModuleKey = (typeof PERMISSION_MODULE_KEYS)[number];

export const PERMISSION_ACTIONS = [
  "view",
  "create",
  "edit",
  "delete",
  "approve",
  "export",
  "manage",
] as const;

export type PermissionAction = (typeof PERMISSION_ACTIONS)[number];

export function isPositionCode(value: string | null | undefined): value is PositionCode {
  return Boolean(value && (POSITION_CODES as readonly string[]).includes(value));
}

export function getPositionDefinition(code: string | null | undefined) {
  if (!isPositionCode(code)) return null;
  return POSITION_CATALOG.find((p) => p.code === code) ?? null;
}

export function getPositionLabel(code: string | null | undefined) {
  return getPositionDefinition(code)?.name ?? "Unassigned position";
}
