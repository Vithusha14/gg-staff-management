import type { ReactNode } from "react";
import { Globe2, ShieldCheck } from "lucide-react";
import { LogoutButton } from "@/components/auth/logout-button";
import type { AuthenticatedProfile } from "@/lib/auth/types";

type RoleDashboardShellProps = {
  profile: AuthenticatedProfile;
  children: ReactNode;
};

const roleLabels = {
  admin: "Admin",
  hr_manager: "HR Manager",
  staff: "Staff",
} as const;

export function RoleDashboardShell({
  profile,
  children,
}: RoleDashboardShellProps) {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
              <Globe2 aria-hidden="true" className="size-6" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-slate-900 sm:text-base">
                Global Guidance
              </p>
              <p className="text-xs text-slate-500">Staff Management Portal</p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-3 sm:gap-5">
            <div className="hidden text-right sm:block">
              <p className="max-w-52 truncate text-sm font-semibold text-slate-800">
                {profile.fullName}
              </p>
              <p className="inline-flex items-center gap-1 text-xs text-slate-500">
                <ShieldCheck aria-hidden="true" className="size-3.5 text-sky-600" />
                {roleLabels[profile.role]}
              </p>
            </div>
            <LogoutButton />
          </div>
        </div>

        <div className="border-t border-slate-100 px-4 py-2 text-center sm:hidden">
          <p className="truncate text-sm font-semibold text-slate-800">
            {profile.fullName}
          </p>
          <p className="text-xs text-slate-500">{roleLabels[profile.role]}</p>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        {children}
      </main>
    </div>
  );
}
