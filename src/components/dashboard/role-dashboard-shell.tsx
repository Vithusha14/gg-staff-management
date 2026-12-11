import type { ReactNode } from "react";
import { Bell, CalendarDays, ChevronDown, MessageSquare, UserRound } from "lucide-react";
import Link from "next/link";
import { LogoutButton } from "@/components/auth/logout-button";
import { ThemeToggle } from "@/components/dashboard/theme-toggle";
import { AttendanceStatusControl } from "@/components/dashboard/attendance-status-control";
import { GlobalSearch } from "@/components/dashboard/global-search";
import {
  CurrentPageTitle,
  PortalNavigation,
} from "@/components/dashboard/portal-navigation";
import { ReminderWatcher } from "@/components/reminders/reminder-watcher";
import type { AuthenticatedProfile } from "@/lib/auth/types";
import { getRoleLabel } from "@/lib/auth/roles.config";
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

export async function RoleDashboardShell({
  profile,
  children,
}: RoleDashboardShellProps) {
  const notificationsPath =
    profile.role === "admin"
      ? "/admin/notifications"
      : profile.role === "hr_manager"
        ? "/hr/notifications"
        : "/staff/notifications";

  const messagesPath =
    profile.role === "admin"
      ? "/admin/communications"
      : profile.role === "hr_manager"
        ? "/hr/communications"
        : "/staff/communications";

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

  const [presence, unread] = await Promise.all([
    loadPresence(profile.id),
    loadUnreadCount(profile.id),
  ]);
  const roleLabel = profile.jobTitle || getRoleLabel(profile.role);
  const shortName =
    profile.fullName.split(/\s+/)[0] ||
    profile.fullName ||
    (profile.role === "staff" ? "Staff" : roleLabel);
  const dateLabel = new Date().toLocaleDateString("en-US", {
    timeZone: "Asia/Colombo",
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  return (
    <div className="flex min-h-screen bg-[var(--bg-app)] text-[var(--text-primary)] lg:flex">
      <PortalNavigation role={profile.role} />
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-[color-mix(in_srgb,var(--bg-surface)_94%,transparent)] backdrop-blur">
          <div className="flex min-h-[64px] items-center gap-3 px-4 sm:px-6 lg:px-8">
            <CurrentPageTitle role={profile.role} />

            <div className="hidden min-w-0 max-w-xl flex-1 lg:block">
              <GlobalSearch role={profile.role} />
            </div>

            <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
              <AttendanceStatusControl
                initialStatus={presence.status}
                initialBranch={presence.branch}
                attendancePath={attendancePath}
                canCheckout={profile.role === "staff"}
              />

              <details className="group relative hidden sm:block">
                <summary className="flex h-9 cursor-pointer list-none items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] px-2.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]">
                  <UserRound className="size-3.5 text-sky-300" aria-hidden />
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
                    {roleLabel} · {presence.branch}
                  </p>
                  <div className="border-t border-[var(--border)] pt-3">
                    <LogoutButton />
                  </div>
                </div>
              </details>

              <span className="mx-0.5 hidden h-6 w-px bg-[var(--border)] sm:block" aria-hidden />

              <Link
                href={notificationsPath}
                aria-label="Notifications"
                className="relative flex size-9 items-center justify-center rounded-full border border-[var(--border)] text-[var(--text-muted)] transition hover:border-[var(--accent)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
              >
                <Bell aria-hidden="true" className="size-4" />
                {unread > 0 ? (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white">
                    {unread > 99 ? "99+" : unread}
                  </span>
                ) : null}
              </Link>

              <Link
                href={eventsPath}
                aria-label="Company events"
                className="flex size-9 items-center justify-center rounded-full border border-[var(--border)] text-teal-300 transition hover:border-teal-400/50 hover:bg-[var(--bg-elevated)]"
              >
                <CalendarDays aria-hidden="true" className="size-4" />
              </Link>

              <Link
                href={messagesPath}
                aria-label="Messages"
                className="flex size-9 items-center justify-center rounded-full border border-[var(--border)] text-[var(--text-muted)] transition hover:border-[var(--accent)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
              >
                <MessageSquare aria-hidden="true" className="size-4" />
              </Link>

              <ThemeToggle />

              <span className="hidden h-9 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] px-3 text-[11px] font-semibold tabular-nums text-[var(--text-secondary)] md:inline-flex">
                <CalendarDays className="size-3.5 text-teal-300" aria-hidden />
                {dateLabel}
              </span>
            </div>
          </div>
          <div className="border-t border-[var(--border)] px-4 py-2 lg:hidden">
            <GlobalSearch role={profile.role} />
          </div>
          <div className="lg:hidden">
            <PortalNavigation role={profile.role} />
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-9">
          {children}
        </main>
        <ReminderWatcher />
      </div>
    </div>
  );
}
