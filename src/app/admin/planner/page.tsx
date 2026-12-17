import { PlannerCalendar } from "@/components/planner/planner-calendar";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export default async function AdminPlannerPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("admin");
  const params = await searchParams;
  const month = Array.isArray(params.month) ? params.month[0] ?? "" : params.month ?? "";
  return <PlannerCalendar requestedMonth={month} />;
}
