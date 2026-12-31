import { Suspense, type ReactNode } from "react";
import { ImpersonationBoundary } from "@/components/auth/impersonation-banner";
import { hasDelegationCookie } from "@/lib/supabase/impersonation";

async function ImpersonationGateInner({ children }: { children: ReactNode }) {
  const waitForDelegation = await hasDelegationCookie();
  return (
    <ImpersonationBoundary waitForDelegation={waitForDelegation}>
      {children}
    </ImpersonationBoundary>
  );
}

/** Reads the impersonation cookie without blocking the first paint of normal sessions. */
export function ImpersonationGate({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<ImpersonationBoundary waitForDelegation={false}>{children}</ImpersonationBoundary>}>
      <ImpersonationGateInner>{children}</ImpersonationGateInner>
    </Suspense>
  );
}
