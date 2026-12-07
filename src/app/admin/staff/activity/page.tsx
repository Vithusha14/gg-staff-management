import { StaffActivityCenter } from "@/components/activity/staff-activity-center";
import { requireRole } from "@/lib/auth/server";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function StaffActivityPage({ searchParams }: Props) {
  await requireRole("admin");
  const params = await searchParams;
  return <StaffActivityCenter searchParams={params} />;
}