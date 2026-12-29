import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PersonMonitoring } from "@/components/monitoring/admin-monitoring";
import { requireRole } from "@/lib/auth/server";
import { loadMonitoringOverview } from "@/lib/monitoring/admin";
import { dayKey, isValidDate } from "@/lib/staff-activity";
import { loadStaffMonitoring } from "@/lib/staff-monitoring";

export const instant = false;

export const metadata: Metadata = { title: "Staff Monitoring | Global Guidance" };

export default async function StaffMonitoringPersonPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("admin");
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const today = dayKey(new Date());
  const date = isValidDate(query.date) && query.date <= today ? query.date : today;
  const [data, overview] = await Promise.all([loadStaffMonitoring(date), loadMonitoringOverview(date)]);
  const person = data.staff.find((item) => item.id === id);
  if (!person) notFound();
  return <PersonMonitoring key={`${id}-${date}`} overview={overview} people={data.staff} person={person} date={date} today={today} />;
}
