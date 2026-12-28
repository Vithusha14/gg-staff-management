import { Suspense, type ReactNode } from "react";
import { Bell, CalendarDays, ChevronDown, UserRound } from "lucide-react";
import Link from "next/link";
import { LogoutButton } from "@/components/auth/logout-button";
import { ThemeToggle } from "@/components/dashboard/theme-toggle";
import { AttendanceStatusControl } from "@/components/dashboard/attendance-status-control";
import { ColomboDateTime } from "@/components/dashboard/colombo-datetime";
import { GlobalSearch } from "@/components/dashboard/global-search";
import {
  CurrentPageTitle,
  PortalNavigation,
} from "@/components/dashboard/portal-navigation";
import { ConnectCallAlert } from "@/components/connect/connect-call-alert";
import { ReminderWatcher } from "@/components/reminders/reminder-watcher";
import type { AuthenticatedProfile } from "@/lib/auth/types";
import { getRoleLabel } from "@/lib/auth/roles.config";
import { getPositionLabel, isPositionCode } from "@/lib/positions/catalog";
import type { WorkStatus } from "@/lib/presence/types";
import { createClient } from "@/lib/supabase/server";

type RoleDashboardShellProps = {
  profile: AuthenticatedProfile;
  children: ReactNode;
};

async function loadPresence(userId: string): Promise<{ status: WorkStatus; branch: string }> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("staff_presence")
    .select("work_status, branch")
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) return { status: "available", branch: "Colombo" };
  return {
    status: (data.work_status as WorkStatus) || "available",
    branch: String(data.branch || "Colombo"),
  };
}

async function loadUnreadCount(userId: string): Promise<number> {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .is("read_at", null);
  if (error) return 0;
  return count ?? 0;
}

export function RoleDashboardShell({
  profile,
  children,
}: RoleDashboardShellProps) {
  const isStudent = profile.role === "student";
  const notificationsPath =
    profile.role === "admin"
      ? "/admin/notifications"
      : profile.role === "hr_manager"
        ? "/hr/notifications"
        : profile.role === "student"
          ? "/student/notifications"
          : "/staff/notifications";

  const attendancePath =
    profile.role === "staff"
      ? "/staff/dashboard?tab=history"
      : profile.role === "hr_manager"
        ? "/hr/attendance"
        : "/admin/attendance";

  const eventsPath =
    profile.role === "admin"
      ? "/admin/events"
      : profile.role === "hr_manager"
        ? "/hr/events"
        : "/staff/events";

  return (
    <div className="flex min-h-screen bg-[var(--bg-app)] text-[var(--text-primary)] lg:flex">
      <PortalNavigation
        role={profile.role}
        positionCode={profile.positionCode}
        title={
          isStudent
            ? "Student Portal"
            : profile.jobTitle ||
              (isPositionCode(profile.positionCode)
                ? getPositionLabel(profile.positionCode)
                : getRoleLabel(profile.role))
        }
        fullName={profile.fullName}
      />
      <div className="min-w-0 flex-1">
        <Suspense fallback={<div className="sticky top-0 z-20 h-16 border-b border-[var(--border)] bg-[var(--bg-surface)]" />}>
          <RoleHeader
            profile={profile}
            isStudent={isStudent}
            notificationsPath={notificationsPath}
            attendancePath={attendancePath}
            eventsPath={eventsPath}
          />
        </Suspense>
        <main className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-9">
          {children}
        </main>
        {!isStudent ? <ReminderWatcher /> : null}
        {!isStudent ? <ConnectCallAlert userId={profile.id} /> : null}
      </div>
    </div>
  );
}

async function RoleHeader({
  profile,
  isStudent,
  notificationsPath,
  attendancePath,
  eventsPath,
}: {
  profile: AuthenticatedProfile;
  isStudent: boolean;
  notificationsPath: string;
  attendancePath: string;
  eventsPath: string;
}) {
  const [presence, unread] = await Promise.all([
    isStudent
      ? Promise.resolve({ status: "available" as WorkStatus, branch: "Student Portal" })
      : loadPresence(profile.id),
    loadUnreadCount(profile.id),
  ]);
  const roleLabel = profile.jobTitle || getRoleLabel(profile.role);
  const shortName =
    profile.fullName.split(/\s+/)[0] ||
    profile.fullName ||
    (profile.role === "staff" ? "Staff" : roleLabel);

  return (
        <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-[color-mix(in_srgb,var(--bg-surface)_94%,transparent)] backdrop-blur">
          <div className="flex min-h-[64px] items-center gap-3 px-4 sm:px-6 lg:px-8">
            <CurrentPageTitle role={profile.role} />

            <div className="hidden min-w-0 max-w-xl flex-1 lg:block">
              <GlobalSearch role={profile.role} />
            </div>

            <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-2.5">
              {!isStudent ? (
                <AttendanceStatusControl
                  initialStatus={presence.status}
                  initialBranch={presence.branch}
                  attendancePath={attendancePath}
                  canCheckout={profile.role === "staff"}
                />
              ) : null}

              <details className="group relative hidden sm:block">
                <summary className="flex h-9 cursor-pointer list-none items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-card)] px-2.5 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent)] hover:bg-[var(--bg-elevated)]">
                  <UserRound className="size-3.5 text-[var(--accent)]" aria-hidden />
                  <span className="max-w-[5.5rem] truncate">{shortName}</span>
                  <ChevronDown className="size-3.5 text-[var(--text-muted)]" aria-hidden />
                </summary>
                <div className="absolute right-0 mt-2 w-64 rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-3 shadow-xl">
                  <p className="truncate px-2 text-sm font-semibold text-[var(--text-primary)]">
                    {profile.fullName}
                  </p>
                  <p className="truncate px-2 pb-1 pt-1 text-xs text-[var(--text-muted)]">
                    {profile.email ?? "Portal account"}
                  </p>
                  <p className="truncate px-2 pb-3 text-xs text-[var(--text-secondary)]">
                    {roleLabel}
                    {!isStudent ? ` · ${presence.branch}` : null}
                  </p>
                  <div className="border-t border-[var(--border)] pt-3">
                    <LogoutButton />
                  </div>
                </div>
              </details>

              <span className="mx-0.5 hidden h-5 w-px bg-[var(--border)] sm:block" aria-hidden />

              <Link
                href={notificationsPath}
                aria-label="Notifications"
                className="relative flex size-9 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--bg-card)] text-[var(--text-secondary)] transition hover:border-[var(--accent)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
              >
                <Bell aria-hidden="true" className="size-4" />
                {unread > 0 ? (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white">
                    {unread > 99 ? "99+" : unread}
                  </span>
                ) : null}
              </Link>

              {!isStudent ? (
                <Link
                  href={eventsPath}
                  aria-label="Company events"
                  className="flex size-9 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--bg-card)] text-[var(--text-secondary)] transition hover:border-[var(--accent)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                >
                  <CalendarDays aria-hidden="true" className="size-4" />
                </Link>
              ) : null}

              <ThemeToggle />

              <span className="hidden h-9 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-card)] px-3 text-[11px] font-semibold tabular-nums text-[var(--text-primary)] md:inline-flex">
                <CalendarDays className="size-3.5 text-[var(--accent)]" aria-hidden />
                <ColomboDateTime />
              </span>
            </div>
          </div>
          <div className="border-t border-[var(--border)] px-4 py-2 lg:hidden">
            <GlobalSearch role={profile.role} />
          </div>
          <div className="lg:hidden">
            <PortalNavigation role={profile.role} positionCode={profile.positionCode} />
          </div>
        </header>
  );
}
