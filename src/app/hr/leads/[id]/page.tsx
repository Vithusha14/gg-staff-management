import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/server";

export const metadata: Metadata = { title: "Lead Details | Global Guidance" };

export default async function HrLeadDetailPage({
  params: _params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireRole("hr_manager");
  redirect("/hr/dashboard");
}
