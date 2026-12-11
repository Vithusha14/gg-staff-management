import type { Metadata } from "next";
import { CommunicationsHub } from "@/components/comms/communications-hub";
import { requireRole } from "@/lib/auth/server";
import { loadCommunicationsHubData } from "@/lib/comms/load-hub";

export const metadata: Metadata = { title: "Communications Hub | Global Guidance" };

export default async function StaffCommunicationsPage() {
  const profile = await requireRole("staff");
  const data = await loadCommunicationsHubData(profile.id);
  return (
    <CommunicationsHub
      roleLabel="Staff"
      currentUserId={profile.id}
      currentUserName={profile.fullName}
      {...data}
    />
  );
}
