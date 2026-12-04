import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/server";

export const metadata: Metadata = { title: "Create Lead | Global Guidance" };

export default async function HrCreateLeadPage() {
  await requireRole("hr_manager");
  redirect("/hr/dashboard");
}
