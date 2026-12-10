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
    <div className="min-h-screen bg-slate-50 text-slate-900 lg:flex">
      <PortalNavigation role={profile.role} />
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
          <div className="flex min-h-[76px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <CurrentPageTitle role={profile.role} />
            <div className="flex items-center gap-2 sm:gap-4">
              <ThemeToggle />
              <Link
                href={notificationsPath}
                aria-label="Notifications"
                className="relative flex size-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition hover:bg-slate-50 hover:text-sky-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700"
              >
                <Bell aria-hidden="true" className="size-[18px]" />
              </Link>
              <details className="group relative">
                <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl border border-slate-200 px-2.5 py-2 hover:bg-slate-50 sm:gap-3 sm:px-3">
                  <span className="flex size-8 items-center justify-center rounded-lg bg-sky-100 text-xs font-bold text-sky-800">
                    {profile.fullName
                      .split(/\s+/)
                      .map((part) => part[0])
                      .slice(0, 2)
                      .join("")
                      .toUpperCase()}
                  </span>
                  <span className="hidden max-w-40 text-left sm:block">
                    <span className="block truncate text-xs font-semibold text-slate-800">
                      {profile.fullName}
                    </span>
                    <span className="block text-[11px] text-slate-500">
                      {profile.jobTitle || getRoleLabel(profile.role)}
                    </span>
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    className="hidden size-4 text-slate-400 sm:block"
                  />
                </summary>
                <div className="absolute right-0 mt-2 w-64 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl">
                  <p className="truncate px-2 text-sm font-semibold text-slate-900">
                    {profile.fullName}
                  </p>
                  <p className="truncate px-2 pb-3 pt-1 text-xs text-slate-500">
                    {profile.email ?? "Portal account"} · {profile.jobTitle || getRoleLabel(profile.role)}
                  </p>
                  <div className="border-t border-slate-100 pt-3">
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
