import { Suspense, type ReactNode } from "react";
import { RoleDashboardShell } from "@/components/dashboard/role-dashboard-shell";
import { EmployeeShell } from "@/components/portal/employee-shell";
import { requireConnect } from "@/lib/connect/access";

export const instant = false;

async function WorkspaceFrame({ children }: { children: ReactNode }) {
  const profile = await requireConnect();
  if (profile.role === "admin" || profile.role === "student") {
    return <RoleDashboardShell profile={profile}>{children}</RoleDashboardShell>;
  }
  return <EmployeeShell profile={profile}>{children}</EmployeeShell>;
}

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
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
      <WorkspaceFrame>{children}</WorkspaceFrame>
    </Suspense>
  );
}
