import type { Metadata } from "next";
import { EmployeeFollowupsCenter } from "@/components/performance/employee-followups-center";
import { requireRole } from "@/lib/auth/server";

export const instant = false;
export const metadata: Metadata = {
  title: "Staff Follow-up | Global Guidance",
};

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function StaffFollowUpPage({ searchParams }: Props) {
  await requireRole("admin");
  return <EmployeeFollowupsCenter role="admin" searchParams={await searchParams} />;
}
