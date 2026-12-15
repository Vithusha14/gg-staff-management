import type { LucideIcon } from "lucide-react";
import {
  BookOpenCheck,
  BriefcaseBusiness,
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
  MapPin,
  MessageSquare,
  Plane,
  Receipt,
  Rocket,
  ShieldCheck,
  Sparkles,
  Users,
  Video,
  Wallet,
} from "lucide-react";
import type { PositionCode } from "./catalog";
import { commonModulePaths } from "./paths";
import type { AppRole } from "@/lib/auth/types";

export type PortalNavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
};

export type PortalNavGroup = {
  label: string;
  items: PortalNavItem[];
};

function myWork(common: ReturnType<typeof commonModulePaths>): PortalNavGroup {
  return {
    label: "My Work",
    items: [
      { label: "My Tasks", href: common.tasks, icon: ListTodo },
      { label: "EOD Report", href: common.eod, icon: FileClock },
      { label: "Attendance", href: common.attendance, icon: CalendarCheck },
      { label: "Leave", href: common.leave, icon: CalendarClock },
      { label: "Follow-ups", href: common.followups, icon: CalendarClock },
      { label: "Communication", href: common.communications, icon: MessageSquare },
      { label: "Documents", href: common.documents, icon: FileText },
      { label: "Notifications", href: common.notifications, icon: CircleAlert },
      { label: "My Profile", href: common.profile, icon: Users },
    ],
  };
}

export function getPortalNavGroups(
  positionCode: PositionCode,
  role: AppRole,
): PortalNavGroup[] {
  const common = commonModulePaths(role);

  if (positionCode === "coo") {
    return [
      {
        label: "COO Portal",
        items: [
          { label: "Operations Dashboard", href: "/portal/coo", icon: LayoutDashboard },
          { label: "Operational Tasks", href: "/portal/coo/operations", icon: ListTodo },
          { label: "Employee Management", href: common.staff, icon: Users },
          { label: "Attendance Oversight", href: common.attendance, icon: CalendarCheck },
          { label: "Staff Performance", href: common.performance, icon: ChartNoAxesCombined },
          { label: "Leave Approvals", href: common.leave, icon: CalendarClock },
          { label: "Petty Cash", href: "/portal/coo/petty-cash", icon: Wallet },
          { label: "Payroll Overview", href: "/portal/coo/payroll", icon: Receipt },
          { label: "Commission Tracking", href: "/portal/coo/commission", icon: ChartNoAxesCombined },
          { label: "Marketing Oversight", href: "/portal/coo/marketing", icon: MessageSquare },
          { label: "Reports & Analytics", href: common.reports, icon: FileText },
          { label: "Process Compliance", href: "/portal/coo/compliance", icon: ShieldCheck },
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
          { label: "Attendance", href: common.attendance, icon: CalendarCheck },
          { label: "Leave Management", href: common.leave, icon: CalendarClock },
          { label: "Training", href: "/portal/admissions-hr/training", icon: BriefcaseBusiness },
          { label: "Documents / Policies", href: "/hr/policies", icon: FileText },
          { label: "Team Reports", href: common.reports, icon: ChartNoAxesCombined },
          { label: "Daily Work Reports", href: common.dailyReports, icon: FileClock },
          { label: "Staff Performance", href: common.performance, icon: ChartNoAxesCombined },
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
          { label: "Payments", href: "/portal/admissions-executive/payments", icon: Wallet },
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
          { label: "Dashboard", href: "/portal/counsellor", icon: LayoutDashboard },
          { label: "Assigned Leads", href: common.leads, icon: Users },
          { label: "Follow-ups", href: common.followups, icon: CalendarClock },
          { label: "Course Finder", href: common.courseFinder, icon: BookOpenCheck },
          { label: "Shortlist / Interests", href: "/portal/counsellor/shortlist", icon: Sparkles },
          { label: "Appointments", href: "/portal/counsellor/appointments", icon: CalendarDays },
          { label: "Interview Prep", href: "/portal/counsellor/interview-prep", icon: FileText },
          { label: "WhatsApp Contact", href: "/portal/counsellor/whatsapp", icon: MessageSquare },
          { label: "Application Tracking", href: "/portal/counsellor/applications", icon: ClipboardList },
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
          { label: "Lead Capture", href: "/staff/leads/new", icon: ClipboardList },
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
          { label: "Email / Comms", href: common.communications, icon: MessageSquare },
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
          { label: "Walk-in Lead", href: "/staff/leads/new", icon: ClipboardList },
          { label: "Visitor History", href: "/portal/front-desk/history", icon: FileClock },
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
          { label: "Overview", href: "/portal/engineering", icon: LayoutDashboard },
          { label: "Projects", href: "/portal/engineering/projects", icon: Code2 },
          { label: "Issues & Tasks", href: "/portal/engineering/issues", icon: ListTodo },
          { label: "Pull Requests", href: "/portal/engineering/pull-requests", icon: GitBranch },
          { label: "Deployments", href: "/portal/engineering/deployments", icon: Rocket },
          { label: "Releases", href: "/portal/engineering/releases", icon: Package },
          { label: "System Health", href: "/portal/engineering/health", icon: HeartPulse },
          { label: "Documentation", href: "/portal/engineering/docs", icon: FileText },
          { label: "Reports", href: "/portal/engineering/reports", icon: ChartNoAxesCombined },
        ],
      },
      myWork(common),
    ];
  }

  return [
    {
      label: "Portal",
      items: [{ label: "Home", href: "/", icon: LayoutDashboard }],
    },
  ];
}
