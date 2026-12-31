"use client";

import { useEffect, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { endImpersonation } from "@/app/admin/staff/impersonation-actions";
import { createClient, getBrowserDelegationAuth, primeBrowserDelegationCookie } from "@/lib/supabase/client";

const MonitoringAgent = dynamic(
  () => import("@/components/monitoring/monitoring-agent").then((mod) => mod.MonitoringAgent),
  { ssr: false },
);

type Status = { active: boolean; required?: boolean; token?: string | null; subjectName?: string | null };

export function ImpersonationExitForm({ className }: { className: string }) {
  return (
    <form
      action={async () => {
        const result = await endImpersonation();
        if (result?.path) window.location.assign(result.path);
      }}
    >
      <button type="submit" className={className}>Exit Impersonation</button>
    </form>
  );
}

export function ImpersonationBoundary({
  children,
  waitForDelegation = false,
}: {
  children: ReactNode;
  waitForDelegation?: boolean;
}) {
  const [status, setStatus] = useState<Status | null>(null);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(!waitForDelegation);
  const pathname = usePathname();
  primeBrowserDelegationCookie(waitForDelegation);
  useEffect(() => {
    if (!waitForDelegation) {
      setStatus({ active: false });
      setReady(true);
      setFailed(false);
      return;
    }
    let stopped = false;
    let active = false;
    const supabase = createClient();
    const refresh = async (force: boolean) => {
      try {
        const next = await getBrowserDelegationAuth(force);
        if (stopped) return;
        const wasActive = active;
        active = next.active;
        if (next.required && !next.active) {
          setStatus({ active: false, required: true, token: null });
          setFailed(true);
          setReady(true);
          return;
        }
        if (next.active) {
          if (!next.token) throw new Error("Delegated token unavailable.");
          await supabase.realtime.setAuth(next.token);
        } else if (wasActive) {
          await supabase.removeAllChannels();
          if (pathname.startsWith("/admin/")) await supabase.realtime.setAuth();
        }
        setStatus(next);
        setReady(true);
        setFailed(false);
      } catch {
        if (!stopped) {
          await supabase.removeAllChannels();
          setFailed(waitForDelegation);
          setReady(true);
        }
      }
    };
    void refresh(false);
    const interval = window.setInterval(() => {
      void refresh(active);
    }, 15_000);
    return () => { stopped = true; window.clearInterval(interval); };
  }, [pathname, waitForDelegation]);

  const blocked = failed || Boolean(status?.required && !status.active);
  if ((waitForDelegation && !ready) || blocked) {
    return <main role="status" className="grid min-h-screen place-items-center p-6 text-center text-sm text-slate-700"><div>{blocked ? "Portal authorization could not be verified." : "Verifying portal access…"}{blocked ? <div className="mt-4 flex justify-center gap-3"><button type="button" onClick={() => window.location.reload()} className="rounded-lg border px-3 py-2">Retry</button><ImpersonationExitForm className="impersonation-exit" /></div> : null}</div></main>;
  }
  return (
    <>
      {status?.active ? <div className="impersonation-banner sticky top-0 z-[100] flex flex-wrap items-center justify-center gap-3 px-4 py-2.5 text-center shadow-sm">
        <span className="impersonation-banner-text">You are impersonating <strong>{status.subjectName || "an employee"}</strong></span>
        <ImpersonationExitForm className="impersonation-exit" />
      </div> : null}
      {children}
      {!waitForDelegation || (ready && status && !status.active) ? <MonitoringAgent /> : null}
    </>
  );
}
