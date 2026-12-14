import { Suspense, type ReactNode } from "react";
import { RoleDashboardShell } from "@/components/dashboard/role-dashboard-shell";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

async function AuthorizedStudentLayout({
  children,
}: {
  children: ReactNode;
}) {
  const profile = await requireRole("student");
  return (
    <RoleDashboardShell profile={profile}>{children}</RoleDashboardShell>
  );
}

export default function StudentLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div
          role="status"
          className="flex min-h-screen items-center justify-center bg-[var(--bg-app)] px-4 text-sm font-medium text-[var(--text-secondary)]"
        >
          Loading your student portal...
        </div>
      }
    >
      <AuthorizedStudentLayout>{children}</AuthorizedStudentLayout>
    </Suspense>
  );
}
