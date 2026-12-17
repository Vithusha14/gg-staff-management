import { Suspense, type ReactNode } from "react";
import { EmployeeShell } from "@/components/portal/employee-shell";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

async function AuthorizedHrLayout({
  children,
}: {
  children: ReactNode;
}) {
  const profile = await requireRole("hr_manager");

  return (
    <EmployeeShell profile={profile}>{children}</EmployeeShell>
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
