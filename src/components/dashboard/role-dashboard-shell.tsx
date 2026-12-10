import type { ReactNode } from "react";
import { Bell, ChevronDown } from "lucide-react";
import Link from "next/link";
import { LogoutButton } from "@/components/auth/logout-button";
import { ThemeToggle } from "@/components/dashboard/theme-toggle";
import {
  CurrentPageTitle,
  PortalNavigation,
} from "@/components/dashboard/portal-navigation";
import { ReminderWatcher } from "@/components/reminders/reminder-watcher";
import type { AuthenticatedProfile } from "@/lib/auth/types";
import { getRoleLabel } from "@/lib/auth/roles.config";

type RoleDashboardShellProps = {
  profile: AuthenticatedProfile;
  children: ReactNode;
};

export function RoleDashboardShell({
  profile,
  children,
}: RoleDashboardShellProps) {
  const notificationsPath =
    profile.role === "admin"
      ? "/admin/notifications"
      : profile.role === "hr_manager"
        ? "/hr/notifications"
        : "/staff/notifications";

  return (
    <div className="flex min-h-screen bg-[var(--bg-app)] text-[var(--text-primary)] lg:flex">
      <PortalNavigation role={profile.role} />
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-[color-mix(in_srgb,var(--bg-surface)_94%,transparent)] backdrop-blur">
          <div className="flex min-h-[76px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <CurrentPageTitle role={profile.role} />
            <div className="flex items-center gap-2 sm:gap-4">
              <ThemeToggle />
              <Link
                href={notificationsPath}
                aria-label="Notifications"
                className="relative flex size-10 items-center justify-center rounded-xl border border-[var(--border)] text-[var(--text-muted)] transition hover:border-[var(--accent)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
              >
                <Bell aria-hidden="true" className="size-[18px]" />
              </Link>
              <details className="group relative">
                <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl border border-[var(--border)] px-2.5 py-2 hover:bg-[var(--bg-elevated)] sm:gap-3 sm:px-3">
                  <span className="flex size-8 items-center justify-center rounded-lg bg-[color-mix(in_srgb,var(--accent)_22%,var(--bg-elevated))] text-xs font-bold text-[var(--text-primary)]">
                    {profile.fullName
                      .split(/\s+/)
                      .map((part) => part[0])
                      .slice(0, 2)
                      .join("")
                      .toUpperCase()}
                  </span>
                  <span className="hidden max-w-40 text-left sm:block">
                    <span className="block truncate text-xs font-semibold text-[var(--text-primary)]">
                      {profile.fullName}
                    </span>
                    <span className="block text-[11px] text-[var(--text-muted)]">
                      {profile.jobTitle || getRoleLabel(profile.role)}
                    </span>
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    className="hidden size-4 text-[var(--text-muted)] sm:block"
                  />
                </summary>
                <div className="absolute right-0 mt-2 w-64 rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-3 shadow-xl">
                  <p className="truncate px-2 text-sm font-semibold text-[var(--text-primary)]">
                    {profile.fullName}
                  </p>
                  <p className="truncate px-2 pb-3 pt-1 text-xs text-[var(--text-muted)]">
                    {profile.email ?? "Portal account"} · {profile.jobTitle || getRoleLabel(profile.role)}
                  </p>
                  <div className="border-t border-[var(--border)] pt-3">
                    <LogoutButton />
                  </div>
                </div>
              </details>
            </div>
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
