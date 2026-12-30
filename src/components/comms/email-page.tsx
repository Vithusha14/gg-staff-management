import Link from "next/link";
import { MessageSquare } from "lucide-react";
import { AdminEmailTabs } from "@/components/comms/admin-email-tabs";
import { EmailPanel } from "@/components/comms/email-panel";
import { UnifiedEmailPanel } from "@/components/comms/unified-email-panel";
import { canUseUnifiedMailbox } from "@/lib/email/unified-access";
import { getHomePath } from "@/lib/positions/paths";
import { loadStaffMailDirectory } from "@/lib/email/staff-directory";
import type { AuthenticatedProfile } from "@/lib/auth/types";
import { commRoleLabel, loadCommunicationsHubData } from "@/lib/comms/load-hub";
import { commonModulePaths } from "@/lib/positions/paths";

export async function EmailPage({ profile, searchParams }: { profile: AuthenticatedProfile; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const [data, directory] = await Promise.all([
    loadCommunicationsHubData(profile.id, profile.role, { email: profile.email, history: false }),
    profile.role === "admin" ? loadStaffMailDirectory() : null,
  ]);
  const gmailFlash = typeof params.gmail === "string" ? params.gmail : null;
  const unified = await canUseUnifiedMailbox(profile);
  const panel = unified ? (
    <UnifiedEmailPanel
      leads={data.leads}
      mailAccounts={data.mailAccounts}
      templates={data.templates}
      staffName={profile.fullName}
      mailSetup={data.mailSetup}
      gmailFlash={gmailFlash}
      homeHref={getHomePath(profile)}
    />
  ) : (
    <EmailPanel
      leads={data.leads}
      mailAccounts={data.mailAccounts}
      templates={data.templates}
      staffName={profile.fullName}
      mailSetup={data.mailSetup}
      gmailFlash={gmailFlash}
    />
  );
  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">Email</h1>
          <p className="mt-1 text-sm font-medium text-[var(--text-secondary)]">{directory ? "Your work inbox and staff company mailboxes." : "Your work inbox inside Global Guidance."}</p>
          <p className="mt-1 text-xs font-semibold text-[var(--text-primary)]">{commRoleLabel(profile)} · {profile.fullName}</p>
        </div>
        <Link href={commonModulePaths(profile).communications} className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]">
          <MessageSquare className="size-3.5" /> Communication Centre
        </Link>
      </header>
      {directory && !data.mailSetup.blocked ? (
        <AdminEmailTabs
          directory={directory}
          configured={data.mailSetup.companyConfigured}
          domain={data.mailSetup.companyDomains[0] ?? "global-guidance.com"}
          initialTab={!gmailFlash && params.view === "staff" ? "staff" : "mine"}
        >
          {panel}
        </AdminEmailTabs>
      ) : panel}
    </div>
  );
}
