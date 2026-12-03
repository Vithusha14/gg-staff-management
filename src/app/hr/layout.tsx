import { Suspense, type ReactNode } from "react";
import { RoleDashboardShell } from "@/components/dashboard/role-dashboard-shell";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

async function AuthorizedHrLayout({
  children,
}: {
  children: ReactNode;
}) {
  const profile = await requireRole("hr_manager");

  return (
    <RoleDashboardShell profile={profile}>{children}</RoleDashboardShell>
  );
}

export default function HrLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div
          role="status"
          className="flex min-h-screen items-center justify-center bg-slate-50 px-4 text-sm font-medium text-slate-600"
        >
          Loading your workspace...
        </div>
      }
    >
      <AuthorizedHrLayout>{children}</AuthorizedHrLayout>
    </Suspense>
  );
}
