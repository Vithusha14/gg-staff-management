import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export const metadata: Metadata = { title: "Edit Lead | Global Guidance" };

export default async function HrEditLeadPage({
  params: _params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireRole("hr_manager");
  redirect("/hr/dashboard");
}
