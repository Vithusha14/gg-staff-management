import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { StaffProfileForm } from "@/components/staff/staff-profile-form";
import { StaffRoleForm } from "@/components/staff/staff-role-form";
import { requireRole } from "@/lib/auth/server";
import { getStaffProfile } from "@/lib/staff/server";

export const metadata: Metadata = {
  title: "Staff Profile | Global Guidance",
};

export default async function AdminStaffProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireRole("admin");
  const { id } = await params;
  const profile = await getStaffProfile(id);

  if (!profile) notFound();

  return (
    <>
      <StaffProfileForm profile={profile} backHref="/admin/staff" />
      <StaffRoleForm profile={profile} />
    </>
  );
}
