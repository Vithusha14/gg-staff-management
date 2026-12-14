"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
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
  LayoutDashboard,
  ListTodo,
  MessageSquare,
  MessageSquareText,
  Search,
  Settings,
  ShieldCheck,
  UserPlus,
  Users,
  UsersRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { AppRole } from "@/lib/auth/types";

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
      { label: "Counselling", href: "/admin/counselling", icon: MessageSquareText },
      { label: "Staff Dashboard", href: "/admin/staff/dashboard", icon: UsersRound },
    ],
  },
  {
    label: "Staff Management",
    items: [
      { label: "All Staff", href: "/admin/staff", icon: Users },
      { label: "Create Staff", href: "/admin/staff/new", icon: UserPlus },
      { label: "Staff Profiles", href: "/admin/staff/profiles", icon: ContactRound },
      { label: "Staff Activity", href: "/admin/staff/activity", icon: Activity },
      { label: "Staff Performance", href: "/admin/staff/performance", icon: ChartNoAxesCombined },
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
      { label: "Notifications", href: "/admin/notifications", icon: Bell },
      { label: "Reports & Analytics", href: "/admin/reports", icon: ChartNoAxesCombined },
      { label: "Planner", href: "/admin/planner", icon: CalendarClock },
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
      { label: "Notifications", href: "/hr/notifications", icon: Bell },
      { label: "My Profile", href: "/hr/profile", icon: ContactRound },
      { label: "Policies", href: "/hr/policies", icon: FileText },
      { label: "Salary & Payslips", href: "/hr/payslips", icon: Wallet },
    ],
  },
];

const staffGroups: NavigationGroup[] = [
  {
    label: "My Workspace",
    items: [
      { label: "Dashboard", href: "/staff/dashboard", icon: LayoutDashboard },
      { label: "Communication Centre", href: "/staff/communications", icon: MessageSquare },
      { label: "My Tasks", href: "/staff/task-board", icon: ListTodo },
      { label: "End of Day Report", href: "/staff/end-of-day-report", icon: FileClock },
      { label: "My Follow-up", href: "/staff/follow-ups", icon: CalendarClock },
      { label: "My Leads", href: "/staff/leads", icon: ClipboardList },
      { label: "Lead Centre", href: "/staff/leads/centre", icon: ClipboardList },
      { label: "Course Finder", href: "/staff/course-finder", icon: Search },
      { label: "Red Flags", href: "/staff/leads/red-flags", icon: CircleAlert },
      { label: "Add Lead", href: "/staff/leads/new", icon: UserPlus },
      { label: "Documents & E-sign", href: "/staff/documents", icon: FileText },
      { label: "My Reminders", href: "/staff/reminders", icon: Bell },
      { label: "My Attendance", href: "/staff/attendance", icon: CalendarCheck },
      { label: "My Leave", href: "/staff/leave", icon: CalendarDays },
      { label: "Company Events", href: "/staff/events", icon: CalendarDays },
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
      { label: "My Applications", href: "/student/applications", icon: BookOpenCheck },
      { label: "My Documents", href: "/student/documents", icon: FileText },
      { label: "Communication", href: "/student/communication", icon: MessageSquare },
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

function NavigationLinks({ role }: { role: AppRole }) {
  const pathname = usePathname();
  const matchingItem = groupByRole[role]
    .flatMap((group) => group.items)
    .filter(
      (item) =>
        pathname === item.href || pathname.startsWith(`${item.href}/`),
    )
    .sort((left, right) => right.href.length - left.href.length)[0];

  return (
    <nav aria-label="Primary navigation" className="space-y-6">
      {groupByRole[role].map((group) => (
        <section key={group.label}>
          <h2 className="px-3 text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--text-muted)]">
            {group.label}
          </h2>
          <ul className="mt-2 space-y-1">
            {group.items.map((item) => {
              const active = matchingItem?.href === item.href;
              const Icon = item.icon;

              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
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
                    className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                      active
                        ? "bg-[color-mix(in_srgb,var(--accent)_18%,var(--bg-elevated))] text-[var(--text-primary)] ring-1 ring-inset ring-[color-mix(in_srgb,var(--accent)_45%,var(--border))]"
                        : "text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <Icon
                      aria-hidden="true"
                      className={`size-[18px] shrink-0 ${active ? "text-[var(--accent)]" : "text-[var(--text-muted)]"}`}
                    />
                    <span>{item.label}</span>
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

export function PortalNavigation({ role }: { role: AppRole }) {
  return (
    <>
      <aside className="sticky top-0 hidden h-screen w-[272px] shrink-0 overflow-y-auto border-r border-[var(--border)] bg-[var(--bg-surface)] px-4 py-6 lg:block">
        <div className="mb-8 flex items-center gap-3 px-2">
          <span className="flex size-11 items-center justify-center rounded-xl bg-[var(--bg-card)] text-[var(--accent)] ring-1 ring-[var(--border)]">
            <ShieldCheck aria-hidden="true" className="size-6" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-extrabold tracking-wide text-[var(--text-primary)]">
              GLOBAL GUIDANCE
            </span>
            <span className="block text-[10px] font-semibold uppercase tracking-[0.15em] text-[var(--text-muted)]">
              {role === "student" ? "Student Portal" : "Staff Management"}
            </span>
          </span>
        </div>
        <NavigationLinks role={role} />
      </aside>

      <details className="group border-b border-[var(--border)] bg-[var(--bg-surface)] lg:hidden">
        <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-semibold text-[var(--text-primary)]">
          <span>Portal navigation</span>
          <span className="text-xs text-[var(--text-muted)] group-open:hidden">Open</span>
          <span className="hidden text-xs text-[var(--text-muted)] group-open:inline">Close</span>
        </summary>
        <div className="max-h-[65vh] overflow-y-auto px-4 pb-5">
          <NavigationLinks role={role} />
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
