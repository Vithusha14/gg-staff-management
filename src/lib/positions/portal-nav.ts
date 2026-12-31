import type { LucideIcon } from "lucide-react";
import {
  Bell,
  BookOpenCheck,
  BriefcaseBusiness,
  FolderOpen,
  UserPlus,
  UserRound,
  GraduationCap,
  Kanban,
  PenLine,
  Building2,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  ChartNoAxesCombined,
  CircleAlert,
  ClipboardList,
  Code2,
  FileClock,
  FileText,
  GitBranch,
  Handshake,
  HeartPulse,
  Package,
  LayoutDashboard,
  ListTodo,
  Mail,
  MapPin,
  MessageSquare,
  MessagesSquare,
  Plane,
  Receipt,
  Rocket,
  ShieldCheck,
  Sparkles,
  Users,
  Video,
  Wallet,
} from "lucide-react";
import { getPositionDefinition, type PositionCode } from "./catalog";
import { commonModulePaths, emailPath } from "./paths";
import type { AppRole } from "@/lib/auth/types";

export type PortalNavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Other routes that belong to this item (highlights it and drives breadcrumbs). */
  alsoMatches?: string[];
};

export type PortalNavGroup = {
  label: string;
  items: PortalNavItem[];
};

function myWork(common: ReturnType<typeof commonModulePaths>): PortalNavGroup {
  return {
    label: "My Work",
    items: [
      { label: "Attendance", href: common.attendance, icon: CalendarCheck },
      { label: "My Tasks", href: common.tasks, icon: ListTodo },
      { label: "EOD Report", href: common.eod, icon: FileClock },
      { label: "Leave", href: common.leave, icon: CalendarClock },
      { label: "Follow-ups", href: common.followups, icon: CalendarClock },
      { label: "Communication", href: common.communications, icon: MessageSquare },
      { label: "Documents", href: common.documents, icon: FileText },
      { label: "Training", href: common.training, icon: GraduationCap },
      { label: "Notifications", href: common.notifications, icon: CircleAlert },
      { label: "My Profile", href: common.profile, icon: Users },
    ],
  };
}

/**
 * Unified sidebar for every position:
 * 1. Overview  2. My Work  3. Employee Services  4. Position Workspace.
 * Common employee modules are identical for all positions (shared implementation).
 * Position workspace items that duplicate a common module are removed.
 */
export function getPortalNavGroups(
  positionCode: PositionCode,
  role: AppRole,
): PortalNavGroup[] {
  const common = commonModulePaths({ role, positionCode });
  const home = getPositionDefinition(positionCode)?.portalPath ?? "/";

  const overview: PortalNavGroup = {
    label: "Overview",
    items: [{ label: "Dashboard", href: home, icon: LayoutDashboard }],
  };
  const myWork: PortalNavGroup = {
    label: "My Work",
    items: [
      { label: "Attendance", href: common.attendance, icon: CalendarCheck },
      { label: "My Tasks", href: common.tasks, icon: ListTodo },
      { label: "EOD Reports", href: common.eod, icon: FileClock },
      { label: "My Follow-ups", href: common.followups, icon: CalendarClock },
    ],
  };
  const services: PortalNavGroup = {
    label: "Employee Services",
    items: [
      { label: "Leave Management", href: common.leave, icon: CalendarClock },
      { label: "Company Events", href: common.events, icon: CalendarDays },
      { label: "Communication Centre", href: common.communications, icon: MessageSquare },
      { label: "Email", href: emailPath({ role, positionCode }), icon: Mail },
      { label: "GG Connect", href: "/workspace/team-chat", icon: MessagesSquare },
      { label: "Notifications", href: common.notifications, icon: Bell },
      { label: "My Profile", href: common.profile, icon: UserRound },
      { label: "Documents", href: "/staff/personal-documents", icon: FolderOpen },
      { label: "Work Reports", href: common.dailyReports, icon: ChartNoAxesCombined },
    ],
  };

  const taken = new Set<string>([home, ...[myWork, services].flatMap((g) => g.items.map((i) => i.href))]);
  const workspace: PortalNavGroup[] = [];
  for (const group of positionWorkspaceGroups(positionCode, role)) {
    const items = group.items.filter((item) => {
      if (taken.has(item.href)) return false;
      taken.add(item.href);
      return true;
    });
    if (items.length === 0) continue;
    workspace.push({
      label: workspace.length === 0 ? "Position Workspace" : group.label,
      items,
    });
  }

  if (showsMyDocuments(positionCode) && !taken.has(common.documents)) {
    const item: PortalNavItem = { label: "My Documents", href: common.documents, icon: FileText };
    if (workspace.length === 0) {
      workspace.push({ label: "Position Workspace", items: [item] });
    } else {
      workspace[0].items.push(item);
    }
  }

  return [overview, myWork, services, ...workspace];
}

/** Lead documents and e-sign. These positions do not use that page. */
const MY_DOCUMENTS_HIDDEN = new Set<PositionCode>([
  "software_engineer",
  "comms_coordinator",
  "marketing_social_lead",
  "front_desk",
]);

export function showsMyDocuments(positionCode: string | null | undefined) {
  return !positionCode || !MY_DOCUMENTS_HIDDEN.has(positionCode as PositionCode);
}

function positionWorkspaceGroups(
  positionCode: PositionCode,
  role: AppRole,
): PortalNavGroup[] {
  return legacyPositionGroups(positionCode, role).filter((g) => g.label !== "My Work");
}

function legacyPositionGroups(
  positionCode: PositionCode,
  role: AppRole,
): PortalNavGroup[] {
  const common = commonModulePaths(role);
  const email = emailPath({ role, positionCode });

  if (positionCode === "coo") {
    return [
      {
        label: "COO Portal",
        items: [
          { label: "Operations Dashboard", href: "/portal/coo", icon: LayoutDashboard },
          { label: "Operational Tasks", href: "/portal/coo/operations", icon: ListTodo },
          { label: "Employee Management", href: common.staff, icon: Users },
          { label: "Attendance Oversight", href: common.attendance, icon: CalendarCheck },
          { label: "Staff Follow-up", href: common.performance, icon: ChartNoAxesCombined },
          { label: "Leave Approvals", href: common.leave, icon: CalendarClock },
          { label: "Petty Cash", href: "/portal/coo/petty-cash", icon: Wallet },
          { label: "Payroll Overview", href: "/portal/coo/payroll", icon: Receipt },
          { label: "Commission Tracking", href: "/portal/coo/commission", icon: ChartNoAxesCombined },
          { label: "Marketing Oversight", href: "/portal/coo/marketing", icon: MessageSquare },
          { label: "Reports & Analytics", href: common.reports, icon: FileText },
          { label: "Process Compliance", href: "/portal/coo/compliance", icon: ShieldCheck },
          { label: "CEO Approval Requests", href: "/portal/coo/approvals", icon: Receipt },
        ],
      },
      myWork(common),
    ];
  }

  if (positionCode === "head_bd_visa") {
    return [
      {
        label: "BD & Visa",
        items: [
          { label: "BD Dashboard", href: "/portal/bd-visa", icon: LayoutDashboard },
          { label: "Counselling Sessions", href: "/portal/bd-visa/counselling", icon: MessageSquare },
          { label: "Visa Processing", href: "/portal/bd-visa/visa", icon: Plane },
          { label: "Partners & Agents", href: "/portal/bd-visa/partners", icon: Handshake },
          { label: "Partner Communications", href: "/portal/bd-visa/partner-comms", icon: Building2 },
          { label: "Visa Checklist", href: "/portal/bd-visa/checklist", icon: ClipboardList },
          { label: "Commission & Expenses", href: "/portal/bd-visa/expenses", icon: Wallet },
          { label: "CP Status", href: "/portal/bd-visa/cp-status", icon: FileText },
          { label: "Daily BD Logs", href: "/portal/bd-visa/logs", icon: FileClock },
          { label: "BD Reports", href: "/portal/bd-visa/reports", icon: ChartNoAxesCombined },
          { label: "Team Performance", href: common.performance, icon: Users },
        ],
      },
      {
        label: "Shared",
        items: [
          { label: "Lead Centre", href: common.leads, icon: ClipboardList },
          { label: "Course Finder", href: common.courseFinder, icon: BookOpenCheck },
        ],
      },
      myWork(common),
    ];
  }

  if (positionCode === "head_admissions_hr") {
    return [
      {
        label: "Admissions",
        items: [
          { label: "Admissions Dashboard", href: "/portal/admissions-hr", icon: LayoutDashboard },
          { label: "Applications Overview", href: "/portal/admissions-hr/applications", icon: BookOpenCheck },
          { label: "Pending / Blocked", href: "/portal/admissions-hr/blocked", icon: CircleAlert },
          { label: "Counsellor Assignment", href: common.leads, icon: Users },
          { label: "Student Pipeline", href: "/portal/admissions-hr/pipeline", icon: ClipboardList },
          { label: "Course Finder", href: common.courseFinder, icon: BookOpenCheck },
        ],
      },
      {
        label: "HR",
        items: [
          { label: "Employees", href: common.staff, icon: Users },
          { label: "Attendance Oversight", href: common.attendance, icon: CalendarCheck },
          { label: "Leave Approvals", href: common.leave, icon: CalendarClock },
          { label: "Training Management", href: common.training, icon: BriefcaseBusiness },
          { label: "SOP Builder", href: "/portal/admissions-hr/sop", icon: PenLine },
          { label: "Payment Overview", href: "/portal/admissions-hr/payments", icon: Wallet },
          { label: "Documents / Policies", href: "/hr/policies", icon: FileText },
          { label: "Team Reports", href: common.reports, icon: ChartNoAxesCombined },
          { label: "Daily Work Reports", href: common.dailyReports, icon: FileClock },
          { label: "Staff Follow-up", href: common.performance, icon: ChartNoAxesCombined },
        ],
      },
      myWork(common),
    ];
  }

  if (positionCode === "admissions_executive") {
    return [
      {
        label: "Admissions Executive",
        items: [
          { label: "Dashboard", href: "/portal/admissions-executive", icon: LayoutDashboard },
          { label: "Submitted Today", href: "/portal/admissions-executive/submitted", icon: BookOpenCheck },
          { label: "Offers & Updates", href: "/portal/admissions-executive/offers", icon: FileText },
          { label: "Pending / Blocked", href: "/portal/admissions-executive/blocked", icon: CircleAlert },
          { label: "Applications", href: "/portal/admissions-executive/applications", icon: ClipboardList },
          { label: "Payment Tracker", href: "/portal/admissions-executive/payments", icon: Wallet },
          { label: "SOP Builder", href: "/portal/admissions-executive/sop", icon: PenLine },
          { label: "Interview Prep", href: "/portal/admissions-executive/interview-prep", icon: Sparkles },
          { label: "Daily Report", href: "/portal/admissions-executive/reports", icon: ChartNoAxesCombined },
          { label: "Course Finder", href: common.courseFinder, icon: BookOpenCheck },
          { label: "Documents", href: common.documents, icon: FileText },
        ],
      },
      myWork(common),
    ];
  }

  if (positionCode === "student_counsellor") {
    return [
      {
        label: "Counsellor",
        items: [
          { label: "Dashboard", href: "/staff/dashboard", icon: LayoutDashboard },
          { label: "Assigned Leads", href: common.leads, icon: Users },
          { label: "Follow-ups", href: common.followups, icon: CalendarClock },
          { label: "Course Finder", href: common.courseFinder, icon: BookOpenCheck },
          { label: "Shortlist / Interests", href: "/portal/counsellor/shortlist", icon: Sparkles },
          { label: "Appointments", href: "/portal/counsellor/appointments", icon: CalendarDays },
          { label: "Interview Prep", href: "/portal/counsellor/interview-prep", icon: FileText },
          { label: "WhatsApp Contact", href: "/portal/counsellor/whatsapp", icon: MessageSquare },
          { label: "Application Tracking", href: "/portal/counsellor/applications", icon: ClipboardList },
          { label: "SOP Builder", href: "/portal/counsellor/sop", icon: PenLine },
        ],
      },
      myWork(common),
    ];
  }

  if (positionCode === "jr_counsellor_tiktok") {
    return [
      {
        label: "Jr Counsellor",
        items: [
          { label: "Dashboard", href: "/portal/jr-counsellor", icon: LayoutDashboard },
          { label: "Assigned Leads", href: common.leads, icon: Users },
          { label: "Follow-ups", href: common.followups, icon: CalendarClock },
          { label: "Course Finder", href: common.courseFinder, icon: BookOpenCheck },
          { label: "WhatsApp Contact", href: "/portal/counsellor/whatsapp", icon: MessageSquare },
          { label: "Interview Prep", href: "/portal/counsellor/interview-prep", icon: Sparkles },
          { label: "Appointments", href: "/portal/counsellor/appointments", icon: CalendarDays },
        ],
      },
      {
        label: "TikTok / Content",
        items: [
          { label: "Content Tracker", href: "/portal/jr-counsellor/content", icon: Video },
          { label: "Content Calendar", href: "/portal/marketing/calendar", icon: CalendarDays },
          { label: "Performance", href: "/portal/jr-counsellor/performance", icon: ChartNoAxesCombined },
        ],
      },
      myWork(common),
    ];
  }

  if (positionCode === "bd_executive") {
    return [
      {
        label: "BD Executive",
        items: [
          { label: "Dashboard", href: "/portal/bd-executive", icon: LayoutDashboard },
          { label: "Partners", href: "/portal/bd-executive/partners", icon: Handshake },
          { label: "Partner Comms", href: "/portal/bd-executive/partner-comms", icon: Building2 },
          { label: "Field Visits", href: "/portal/bd-executive/field-visits", icon: MapPin },
          { label: "Daily BD Log", href: "/portal/bd-executive/logs", icon: FileClock },
          { label: "Expense Claims", href: "/portal/bd-executive/expenses", icon: Wallet },
          { label: "Follow-ups", href: common.followups, icon: CalendarClock },
          { label: "BD Reports", href: "/portal/bd-executive/reports", icon: ChartNoAxesCombined },
        ],
      },
      myWork(common),
    ];
  }

  if (positionCode === "marketing_social_lead") {
    return [
      {
        label: "Marketing",
        items: [
          { label: "Dashboard", href: "/portal/marketing", icon: LayoutDashboard },
          { label: "Content Production", href: "/portal/marketing/content", icon: Video },
          { label: "Content Calendar", href: "/portal/marketing/calendar", icon: CalendarDays },
          { label: "Campaigns", href: "/portal/marketing/campaigns", icon: ChartNoAxesCombined },
          { label: "Lead Sources", href: "/portal/marketing/lead-sources", icon: ClipboardList },
          { label: "Analytics", href: "/portal/marketing/analytics", icon: ChartNoAxesCombined },
        ],
      },
      myWork(common),
    ];
  }

  if (positionCode === "comms_coordinator") {
    return [
      {
        label: "Coordinator",
        items: [
          { label: "Dashboard", href: "/portal/comms-coordinator", icon: LayoutDashboard },
          { label: "Key Tasks", href: common.tasks, icon: ListTodo },
          { label: "Meetings", href: "/portal/comms-coordinator/meetings", icon: CalendarDays },
          { label: "Email / Comms", href: email, icon: Mail },
          { label: "Document Registry", href: "/portal/comms-coordinator/documents", icon: FileText },
          { label: "Daily Report", href: "/portal/comms-coordinator/reports", icon: ChartNoAxesCombined },
        ],
      },
      myWork(common),
    ];
  }

  if (positionCode === "front_desk") {
    return [
      {
        label: "Front Desk",
        items: [
          { label: "Dashboard", href: "/portal/front-desk", icon: LayoutDashboard },
          { label: "Visitor Log", href: "/portal/front-desk/visitors", icon: Users },
          { label: "Appointments", href: "/portal/front-desk/appointments", icon: CalendarDays },
          { label: "Visitor History", href: "/portal/front-desk/history", icon: FileClock },
          { label: "Lead Centre", href: "/staff/leads/centre", icon: ClipboardList, alsoMatches: ["/staff/leads"] },
          { label: "Red Flags", href: "/staff/leads/red-flags", icon: CircleAlert },
          { label: "Add Lead", href: "/staff/leads/new", icon: UserPlus },
          { label: "Petty Cash", href: "/staff/petty-cash", icon: Wallet },
          { label: "Daily Report", href: "/portal/front-desk/reports", icon: ChartNoAxesCombined },
        ],
      },
      myWork(common),
    ];
  }

  if (positionCode === "software_engineer") {
    return [
      {
        label: "Engineering",
        items: [
          { label: "Overview", href: "/portal/software-engineer", icon: LayoutDashboard },
          { label: "Projects", href: "/portal/software-engineer/projects", icon: Code2 },
          { label: "Repositories", href: "/portal/software-engineer/repositories", icon: GitBranch },
          { label: "Bugs & Tasks", href: "/portal/software-engineer/issues", icon: ListTodo },
          { label: "Workflow Board", href: "/portal/software-engineer/workflow", icon: Kanban },
          { label: "Pull Requests", href: "/portal/software-engineer/pull-requests", icon: GitBranch },
          { label: "Deployments", href: "/portal/software-engineer/deployments", icon: Rocket },
          { label: "Releases", href: "/portal/software-engineer/releases", icon: Package },
          { label: "System Health", href: "/portal/software-engineer/health", icon: HeartPulse },
          { label: "Documentation", href: "/portal/software-engineer/docs", icon: FileText },
          { label: "Reports", href: "/portal/software-engineer/reports", icon: ChartNoAxesCombined },
        ],
      },
      myWork(common),
    ];
  }

  // Positions added later without a bespoke workspace still get the full common sections.
  return [];
}

/**
 * Finds the sidebar item that matches the current URL. Items with a `?tab=` query
 * (shared staff dashboard tabs) only match when the tab is the same.
 */
export function matchPortalNavItem(
  groups: PortalNavGroup[],
  pathname: string,
  tab: string | null,
): { item: PortalNavItem; group: PortalNavGroup } | null {
  let best: { item: PortalNavItem; group: PortalNavGroup; score: number } | null = null;
  for (const group of groups) {
    for (const item of group.items) {
      for (const candidate of [item.href, ...(item.alsoMatches ?? [])]) {
        const [path, query] = candidate.split("?");
        const itemTab = query ? new URLSearchParams(query).get("tab") : null;
        const pathMatches = pathname === path || (path !== "/" && pathname.startsWith(`${path}/`));
        if (!pathMatches) continue;
        // One sidebar item per route: every tab of the same page keeps its item highlighted.
        const score = path.length * 10 + (itemTab && itemTab === tab ? 5 : 0) + (pathname === path ? 2 : 0);
        if (!best || score > best.score) best = { item, group, score };
      }
    }
  }
  return best ? { item: best.item, group: best.group } : null;
}
