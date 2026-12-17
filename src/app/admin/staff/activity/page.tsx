import type { Metadata } from "next";
import { StaffMonitoring } from "@/components/activity/staff-monitoring";
import { requireRole } from "@/lib/auth/server";

export const instant = false;
export const metadata: Metadata = {
  title: "Staff Activity | Global Guidance",
};

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function StaffActivityPage({ searchParams }: Props) {
  await requireRole("admin");
  const params = await searchParams;
  return <StaffMonitoring searchParams={params} />;
}
