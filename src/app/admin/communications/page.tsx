import type { Metadata } from "next";
import { CommunicationCentre } from "@/components/comms/communication-centre";
import { requireRole } from "@/lib/auth/server";
import { loadCommunicationsHubData } from "@/lib/comms/load-hub";

export const instant = false;

export const metadata: Metadata = { title: "Communication Centre | Admin" };

export default async function AdminCommunicationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const profile = await requireRole("admin");
  const params = await searchParams;
  const data = await loadCommunicationsHubData(profile.id, "admin");
  const tab = typeof params.tab === "string" ? params.tab : null;
  const gmailFlash = typeof params.gmail === "string" ? params.gmail : null;
  const lead = typeof params.lead === "string" ? params.lead : null;

  return (
    <CommunicationCentre
      roleLabel="Admin"
      currentUserId={profile.id}
      currentUserName={profile.fullName}
      initialTab={tab}
      gmailFlash={gmailFlash}
      initialLeadId={lead}
      {...data}
    />
  );
}
