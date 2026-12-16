import { Suspense, type ReactNode } from "react";

export const instant = false;

/** All position portals read the session (cookies) – stream them behind a Suspense boundary. */
export default function PortalRootLayout({ children }: { children: ReactNode }) {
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
      {children}
    </Suspense>
  );
}
