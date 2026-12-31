import type { Metadata } from "next";
import { PlannerCalendar } from "@/components/planner/planner-calendar";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export const metadata: Metadata = { title: "Calendar | Global Guidance" };

export default async function AdminPlannerPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const admin = await requireRole("admin");
  const params = await searchParams;
  const month = Array.isArray(params.month) ? params.month[0] ?? "" : params.month ?? "";
  return <PlannerCalendar requestedMonth={month} ownerId={admin.id} />;
}
