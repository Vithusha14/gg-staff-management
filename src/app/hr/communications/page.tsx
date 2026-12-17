import type { Metadata } from "next";
import { CommunicationCentre } from "@/components/comms/communication-centre";
import { requireRole } from "@/lib/auth/server";
import { loadCommunicationsHubData } from "@/lib/comms/load-hub";

export const instant = false;

export const metadata: Metadata = { title: "Communication Centre | HR" };

export default async function HrCommunicationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const profile = await requireRole("hr_manager");
  const params = await searchParams;
  const data = await loadCommunicationsHubData(profile.id, "hr_manager");
  const tab = typeof params.tab === "string" ? params.tab : null;
  const gmailFlash = typeof params.gmail === "string" ? params.gmail : null;
  const lead = typeof params.lead === "string" ? params.lead : null;

  return (
    <CommunicationCentre
      roleLabel="HR"
      currentUserId={profile.id}
      currentUserName={profile.fullName}
      initialTab={tab}
      gmailFlash={gmailFlash}
      initialLeadId={lead}
      {...data}
    />
  );
}
