import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { StaffProfileForm } from "@/components/staff/staff-profile-form";
import { requireRole } from "@/lib/auth/server";
import { getStaffProfile } from "@/lib/staff/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Staff Profile | Global Guidance",
};

export default async function HrStaffProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const viewer = await requireRole("hr_manager");
  const { id } = await params;
  if (viewer.id === id) notFound();
  const profile = await getStaffProfile(id);

  if (!profile) notFound();

  return <StaffProfileForm profile={profile} backHref="/hr/staff" />;
}
