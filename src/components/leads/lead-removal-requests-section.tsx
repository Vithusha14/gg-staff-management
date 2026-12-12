import { LeadRemovalRequestsPanel } from "@/components/leads/lead-removal-requests-panel";
import { getPendingLeadRemovalRequests } from "@/lib/leads/server";

export async function LeadRemovalRequestsSection({
  detailBasePath,
}: {
  detailBasePath: string;
}) {
  const requests = await getPendingLeadRemovalRequests();
  return (
    <LeadRemovalRequestsPanel
      requests={requests}
      detailBasePath={detailBasePath}
      alwaysShow
    />
  );
}
