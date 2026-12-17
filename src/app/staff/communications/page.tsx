import type { Metadata } from "next";
import { CommunicationCentre } from "@/components/comms/communication-centre";
import { requireEmployee } from "@/lib/auth/server";
import { loadCommunicationsHubData } from "@/lib/comms/load-hub";

export const instant = false;

export const metadata: Metadata = { title: "Communication Centre | Global Guidance" };

export default async function StaffCommunicationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const profile = await requireEmployee();
  const params = await searchParams;
  const data = await loadCommunicationsHubData(profile.id, "staff");
  const tab = typeof params.tab === "string" ? params.tab : null;
  const gmailFlash = typeof params.gmail === "string" ? params.gmail : null;
  const lead = typeof params.lead === "string" ? params.lead : null;

  return (
    <CommunicationCentre
      roleLabel="Staff"
      currentUserId={profile.id}
      currentUserName={profile.fullName}
      initialTab={tab}
      gmailFlash={gmailFlash}
      initialLeadId={lead}
      {...data}
    />
  );
}
