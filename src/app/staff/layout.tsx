import { Suspense, type ReactNode } from "react";
import { EmployeeShell } from "@/components/portal/employee-shell";
import { requireEmployee } from "@/lib/auth/server";

export const instant = false;

async function AuthorizedStaffLayout({
  children,
}: {
  children: ReactNode;
}) {
  const profile = await requireEmployee();

  return (
    <EmployeeShell profile={profile}>{children}</EmployeeShell>
  );
}

export default function StaffLayout({ children }: { children: ReactNode }) {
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
      <AuthorizedStaffLayout>{children}</AuthorizedStaffLayout>
    </Suspense>
  );
}
