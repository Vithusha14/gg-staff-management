import type { Metadata } from "next";
import { CommunicationsHub } from "@/components/comms/communications-hub";
import { requireRole } from "@/lib/auth/server";
import { loadCommunicationsHubData } from "@/lib/comms/load-hub";

export const metadata: Metadata = { title: "Communications Hub | HR" };

export default async function HrCommunicationsPage() {
  const profile = await requireRole("hr_manager");
  const data = await loadCommunicationsHubData(profile.id);
  return (
    <CommunicationsHub
      roleLabel="HR"
      currentUserId={profile.id}
      currentUserName={profile.fullName}
      {...data}
    />
  );
}
