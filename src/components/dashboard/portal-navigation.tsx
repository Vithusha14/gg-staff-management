"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Activity,
  Bell,
  BookOpenCheck,
  BriefcaseBusiness,
  Building2,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  ChartNoAxesCombined,
  CircleAlert,
  ClipboardList,
  ContactRound,
  FileClock,
  FileText,
  FileWarning,
  GitBranch,
  GraduationCap,
  Heart,
  LayoutDashboard,
  ListTodo,
  Mail,
  MessageSquare,
  MessageSquareText,
  MessagesSquare,
  Receipt,
  Search,
  Settings,
  ShieldCheck,
  Table2,
  UserPlus,
  Users,
  UsersRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { BrandMark } from "@/components/brand/brand-logo";
import { SidebarHeader, SidebarLogout } from "@/components/dashboard/sidebar-controls";
import type { AppRole } from "@/lib/auth/types";

const SIDEBAR_COLLAPSED_KEY = "gg-sidebar-collapsed";

type NavigationItem = {
  label: string;
  href: string;
  icon: LucideIcon;
};

type NavigationGroup = {
  label: string;
  items: NavigationItem[];
};

const adminGroups: NavigationGroup[] = [
  {
    label: "Dashboards",
    items: [
      { label: "Admin Overview", href: "/admin/dashboard", icon: LayoutDashboard },
      { label: "Information", href: "/admin/information", icon: Building2 },
      { label: "Leads Dashboard", href: "/admin/leads/dashboard", icon: ChartNoAxesCombined },
      { label: "Admissions", href: "/admin/admissions", icon: BookOpenCheck },
      { label: "Course Finder", href: "/admin/course-finder", icon: Search },
      { label: "Student Applications", href: "/admin/student-applications", icon: FileText },
      { label: "Counselling", href: "/admin/counselling", icon: MessageSquareText },
      { label: "Staff Dashboard", href: "/admin/staff/dashboard", icon: UsersRound },
    ],
  },
  {
    label: "Masters & Finance",
    items: [
      { label: "Universities", href: "/admin/universities", icon: Building2 },
      { label: "Courses", href: "/admin/courses", icon: BookOpenCheck },
      { label: "Application Portals", href: "/admin/application-portals", icon: Table2 },
      { label: "Finance Overview", href: "/admin/finance", icon: Wallet },
      { label: "Commission", href: "/admin/finance/commission", icon: ChartNoAxesCombined },
      { label: "Revenue", href: "/admin/finance/revenue", icon: Receipt },
      { label: "CEO Approvals", href: "/admin/finance/approvals", icon: ShieldCheck },
      { label: "Payroll Overview", href: "/admin/finance/payroll", icon: Wallet },
    ],
  },
  {
    label: "Staff Management",
    items: [
      { label: "All Staff", href: "/admin/staff", icon: Users },
      { label: "Create Staff", href: "/admin/staff/new", icon: UserPlus },
      { label: "Password Requests", href: "/admin/staff/password-requests", icon: ShieldCheck },
      { label: "Staff Activity", href: "/admin/staff/activity", icon: Activity },
      { label: "Staff Follow-up", href: "/admin/staff/follow-up", icon: ChartNoAxesCombined },
      { label: "Positions & Permissions", href: "/admin/positions", icon: ShieldCheck },
    ],
  },
  {
    label: "Leads",
    items: [
      { label: "Leads", href: "/admin/leads", icon: ClipboardList },
      { label: "Lead Centre", href: "/admin/leads/centre", icon: ClipboardList },
      { label: "New Leads", href: "/admin/leads/new-portal", icon: UserPlus },
      { label: "Course Finder", href: "/admin/course-finder", icon: Search },
      { label: "Lead Distribution", href: "/admin/leads/distribution", icon: UsersRound },
      { label: "Removal Requests", href: "/admin/leads/removal-requests", icon: FileWarning },
      { label: "Red Flags", href: "/admin/leads/red-flags", icon: CircleAlert },
      { label: "Unassigned Leads", href: "/admin/leads/unassigned", icon: CircleAlert },
      { label: "Pipeline", href: "/admin/leads/pipeline", icon: GitBranch },
      { label: "Follow-Ups", href: "/admin/leads/follow-ups", icon: CalendarClock },
      { label: "Uni Follow-Ups", href: "/admin/leads/university-follow-ups", icon: BookOpenCheck },
    ],
  },
  {
    label: "HR Management",
    items: [
      { label: "HR Overview", href: "/admin/hr", icon: BriefcaseBusiness },
      { label: "Daily Work Reports", href: "/admin/daily-work-reports", icon: FileClock },
      { label: "HR Activity", href: "/admin/hr/activity", icon: FileClock },
      { label: "Staff Monitoring", href: "/admin/hr/staff", icon: Users },
      { label: "Lead Monitoring", href: "/admin/hr/leads", icon: ClipboardList },
    ],
  },
  {
    label: "Collaboration",
    items: [
      { label: "Communication Centre", href: "/admin/communications", icon: MessageSquare },
      { label: "Email", href: "/admin/communications/email", icon: Mail },
      { label: "GG Connect", href: "/workspace/team-chat", icon: MessagesSquare },
    ],
  },
  {
    label: "Other",
    items: [
      { label: "Tasks", href: "/admin/tasks", icon: ListTodo },
      { label: "Attendance", href: "/admin/attendance", icon: CalendarCheck },
      { label: "Leave Management", href: "/admin/leave", icon: CalendarDays },
      { label: "Petty Cash", href: "/admin/petty-cash", icon: Wallet },
      { label: "Company Events", href: "/admin/events", icon: CalendarDays },
      { label: "Training", href: "/admin/training", icon: GraduationCap },
      { label: "Notifications", href: "/admin/notifications", icon: Bell },
      { label: "Reports & Analytics", href: "/admin/reports", icon: ChartNoAxesCombined },
      { label: "Calendar", href: "/admin/planner", icon: CalendarClock },
      { label: "My Profile", href: "/admin/profile", icon: ContactRound },
      { label: "Settings", href: "/admin/settings", icon: Settings },
    ],
  },
];

const hrGroups: NavigationGroup[] = [
  {
    label: "HR Workspace",
    items: [
      // Same personal-work ratio as Staff: overview → comms → tasks → EOD, then team tools
      { label: "HR Overview", href: "/hr/dashboard", icon: LayoutDashboard },
      { label: "Communication Centre", href: "/hr/communications", icon: MessageSquare },
      { label: "Email", href: "/hr/communications/email", icon: Mail },
      { label: "GG Connect", href: "/workspace/team-chat", icon: MessagesSquare },
      { label: "My Tasks", href: "/hr/my-tasks", icon: ListTodo },
      { label: "End of Day Report", href: "/hr/end-of-day-report", icon: FileClock },
      { label: "Task Monitoring", href: "/hr/tasks", icon: ListTodo },
      { label: "Daily Operations", href: "/hr/daily-operations", icon: ClipboardList },
      { label: "Daily Work Reports", href: "/hr/daily-work-reports", icon: FileClock },
      { label: "HR Reports", href: "/hr/reports", icon: ChartNoAxesCombined },
      { label: "Staff Management", href: "/hr/staff", icon: Users },
      { label: "Attendance", href: "/hr/attendance", icon: CalendarCheck },
      { label: "Leave Review", href: "/hr/leave", icon: CalendarDays },
      { label: "Staff Follow-Ups", href: "/hr/performance", icon: ChartNoAxesCombined },
      { label: "Lead Follow-ups", href: "/hr/follow-ups", icon: CalendarClock },
      { label: "Lead Centre", href: "/hr/leads/centre", icon: ClipboardList },
      { label: "New Leads", href: "/hr/leads/new-portal", icon: UserPlus },
      { label: "Course Finder", href: "/hr/course-finder", icon: Search },
      { label: "Removal Requests", href: "/hr/leads/removal-requests", icon: FileWarning },
      { label: "Red Flags", href: "/hr/leads/red-flags", icon: CircleAlert },
      { label: "Company Events", href: "/hr/events", icon: CalendarDays },
      { label: "Training", href: "/hr/training", icon: GraduationCap },
      { label: "Notifications", href: "/hr/notifications", icon: Bell },
      { label: "My Profile", href: "/hr/profile", icon: ContactRound },
      { label: "Policies", href: "/hr/policies", icon: FileText },
      { label: "My Payslips", href: "/hr/payslips", icon: Wallet },
      { label: "Salary Sheet", href: "/hr/salary-sheet", icon: Table2 },
    ],
  },
];

const staffGroups: NavigationGroup[] = [
  {
    label: "My Workspace",
    items: [
      { label: "Dashboard", href: "/staff/dashboard", icon: LayoutDashboard },
      { label: "Communication Centre", href: "/staff/communications", icon: MessageSquare },
      { label: "Email", href: "/staff/communications/email", icon: Mail },
      { label: "GG Connect", href: "/workspace/team-chat", icon: MessagesSquare },
      { label: "My Attendance", href: "/staff/attendance", icon: CalendarCheck },
      { label: "My Tasks", href: "/staff/task-board", icon: ListTodo },
      { label: "End of Day Report", href: "/staff/end-of-day-report", icon: FileClock },
      { label: "My Follow-up", href: "/staff/follow-ups", icon: CalendarClock },
      { label: "My Leads", href: "/staff/leads", icon: ClipboardList },
      { label: "Lead Centre", href: "/staff/leads/centre", icon: ClipboardList },
      { label: "Course Finder", href: "/staff/course-finder", icon: Search },
      { label: "Red Flags", href: "/staff/leads/red-flags", icon: CircleAlert },
      { label: "Add Lead", href: "/staff/leads/new", icon: UserPlus },
      { label: "Documents", href: "/staff/personal-documents", icon: FileText },
      { label: "Documents & E-sign", href: "/staff/documents", icon: FileText },
      { label: "My Reminders", href: "/staff/reminders", icon: Bell },
      { label: "My Leave", href: "/staff/leave", icon: CalendarDays },
      { label: "Company Events", href: "/staff/events", icon: CalendarDays },
      { label: "Training", href: "/staff/training", icon: GraduationCap },
      { label: "Notifications", href: "/staff/notifications", icon: Bell },
      { label: "My Profile", href: "/staff/profile", icon: ContactRound },
    ],
  },
];

const studentGroups: NavigationGroup[] = [
  {
    label: "Student Portal",
    items: [
      { label: "Dashboard", href: "/student/dashboard", icon: LayoutDashboard },
      { label: "Course Finder", href: "/student/course-finder", icon: Search },
      { label: "My Interests", href: "/student/interests", icon: Heart },
      { label: "My Applications", href: "/student/applications", icon: BookOpenCheck },
      { label: "My Documents", href: "/student/documents", icon: FileText },
      { label: "GG Connect", href: "/workspace/team-chat", icon: MessagesSquare },
      { label: "Follow-ups", href: "/student/follow-ups", icon: CalendarClock },
      { label: "Notifications", href: "/student/notifications", icon: Bell },
      { label: "My Profile", href: "/student/profile", icon: ContactRound },
    ],
  },
];

const groupByRole: Record<AppRole, NavigationGroup[]> = {
  admin: adminGroups,
  hr_manager: hrGroups,
  staff: staffGroups,
  student: studentGroups,
};

function useSidebarCollapsed() {
  const [collapsed, setCollapsed] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1");
    } catch {
      setCollapsed(false);
    }
    setReady(true);
  }, []);

  function toggle() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  return { collapsed, toggle, ready };
}

function navigationGroups(role: AppRole, positionCode?: string | null): NavigationGroup[] {
  const groups = groupByRole[role];
  if (role !== "staff" || positionCode === "student_counsellor" || positionCode === "front_desk") return groups;
  return groups.map((group) => ({
    ...group,
    items: group.items.filter((item) => item.href !== "/staff/leads/new"),
  }));
}

function NavigationLinks({
  role,
  positionCode,
  collapsed = false,
}: {
  role: AppRole;
  positionCode?: string | null;
  collapsed?: boolean;
}) {
  const pathname = usePathname();
  const groups = navigationGroups(role, positionCode);
  const matchingItem = groups
    .flatMap((group) => group.items)
    .filter(
      (item) =>
        pathname === item.href || pathname.startsWith(`${item.href}/`),
    )
    .sort((left, right) => right.href.length - left.href.length)[0];

  return (
    <nav aria-label="Primary navigation" className="space-y-6">
      {groups.map((group) => (
        <section key={group.label}>
          {!collapsed ? (
            <h2 className="px-3 text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--text-muted)]">
              {group.label}
            </h2>
          ) : (
            <div
              className="mx-auto mb-1 h-px w-8 bg-[var(--border)]"
              aria-hidden
            />
          )}
          <ul className={`mt-2 space-y-1 ${collapsed ? "mt-2" : ""}`}>
            {group.items.map((item) => {
              const active = matchingItem?.href === item.href;
              const Icon = item.icon;

              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    title={collapsed ? item.label : undefined}
                    aria-label={collapsed ? item.label : undefined}
                    aria-current={active ? "page" : undefined}
                    onClick={() => {
                      if (!active) {
                        try {
                          const key = "gg-nav";
                          const depth = Number(sessionStorage.getItem(key) || "0");
                          sessionStorage.setItem(key, String(depth + 1));
                        } catch {
                          /* ignore */
                        }
                      }
                    }}
                    className={`flex items-center rounded-xl text-sm font-medium transition ${
                      collapsed
                        ? "mx-auto size-10 justify-center px-0"
                        : "gap-3 px-3 py-2.5"
                    } ${
                      active
                        ? "bg-[color-mix(in_srgb,var(--accent)_18%,var(--bg-elevated))] text-[var(--text-primary)] ring-1 ring-inset ring-[color-mix(in_srgb,var(--accent)_45%,var(--border))]"
                        : "text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <Icon
                      aria-hidden="true"
                      className={`size-[18px] shrink-0 ${active ? "text-[var(--accent)]" : "text-[var(--text-muted)]"}`}
                    />
                    {!collapsed ? <span className="truncate">{item.label}</span> : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </nav>
  );
}

export function PortalNavigation({
  role,
  positionCode,
  title,
  fullName,
}: {
  role: AppRole;
  positionCode?: string | null;
  title?: string;
  fullName?: string;
}) {
  const { collapsed, toggle, ready } = useSidebarCollapsed();
  const isCollapsed = ready && collapsed;

  return (
    <>
      <aside
        className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r border-[var(--border)] bg-[var(--bg-surface)] transition-[width] duration-200 ease-out lg:flex ${
          isCollapsed ? "w-[76px]" : "w-[272px]"
        }`}
      >
        <SidebarHeader
          collapsed={isCollapsed}
          onToggle={toggle}
          title={title || (role === "student" ? "Student Portal" : "Staff Management")}
          subtitle={fullName}
        />

        <div className={`min-h-0 flex-1 overflow-y-auto py-4 ${isCollapsed ? "px-2" : "px-4"}`}>
          <NavigationLinks role={role} positionCode={positionCode} collapsed={isCollapsed} />
        </div>

        <SidebarLogout collapsed={isCollapsed} />
      </aside>

      <details className="group border-b border-[var(--border)] bg-[var(--bg-surface)] lg:hidden">
        <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-semibold text-[var(--text-primary)]">
          <span className="flex items-center gap-2">
            <BrandMark className="size-7" />
            Portal navigation
          </span>
          <span className="text-xs text-[var(--text-muted)] group-open:hidden">Open</span>
          <span className="hidden text-xs text-[var(--text-muted)] group-open:inline">Close</span>
        </summary>
        <div className="max-h-[65vh] overflow-y-auto">
          <div className="px-4 pb-5">
            <NavigationLinks role={role} positionCode={positionCode} collapsed={false} />
          </div>
          <SidebarLogout />
        </div>
      </details>
    </>
  );
}

export function CurrentPageTitle({ role }: { role: AppRole }) {
  // Page content owns the title (SectionHeading / page h1). Avoid repeating
  // "Global Guidance / {page}" above every staff screen.
  void role;
  return null;
}
