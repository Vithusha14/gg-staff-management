import type { Metadata } from "next";
import { CommunicationsHub } from "@/components/comms/communications-hub";
import { requireRole } from "@/lib/auth/server";
import { loadCommunicationsHubData } from "@/lib/comms/load-hub";

export const metadata: Metadata = { title: "Communications Hub | Admin" };

export default async function AdminCommunicationsPage() {
  const profile = await requireRole("admin");
  const data = await loadCommunicationsHubData(profile.id);
  return (
    <CommunicationsHub
      roleLabel="Admin"
      currentUserId={profile.id}
      currentUserName={profile.fullName}
      {...data}
    />
  );
}
