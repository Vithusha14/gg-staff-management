import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CommunicationCentre } from "@/components/comms/communication-centre";
import { requireRole } from "@/lib/auth/server";
import { commRoleLabel, connectHrefForLead, legacyChatRedirect, loadCommunicationsHubData } from "@/lib/comms/load-hub";
import { canUseUnifiedMailbox } from "@/lib/email/unified-access";
import { getHomePath } from "@/lib/positions/paths";

export const instant = false;

export const metadata: Metadata = { title: "Communication Centre | Admin" };

export default async function AdminCommunicationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const profile = await requireRole("admin");
  const params = await searchParams;
  const tab = typeof params.tab === "string" ? params.tab : null;
  const gmailFlash = typeof params.gmail === "string" ? params.gmail : null;
  const lead = typeof params.lead === "string" ? params.lead : null;
  const moved = legacyChatRedirect(tab, lead);
  if (moved) redirect(moved);
  const data = await loadCommunicationsHubData(profile.id, profile.role, { email: profile.email });

  return (
    <CommunicationCentre
      roleLabel={commRoleLabel(profile)}
      currentUserName={profile.fullName}
      initialTab={tab}
      gmailFlash={gmailFlash}
      connectHref={connectHrefForLead(lead)}
      unifiedMail={await canUseUnifiedMailbox(profile)}
      homeHref={getHomePath(profile)}
      {...data}
    />
  );
}
