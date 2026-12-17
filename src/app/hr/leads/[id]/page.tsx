import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export const metadata: Metadata = { title: "Lead Details | Global Guidance" };

export default async function HrLeadDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireRole("hr_manager");
  const { id } = await params;
  redirect(`/hr/leads/centre?lead=${encodeURIComponent(id)}&tab=profile`);
}
