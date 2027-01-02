import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { StaffDeleteButton } from "@/components/staff/staff-delete-button";
import { StaffPasswordResetForm } from "@/components/staff/staff-password-reset-form";
import { StaffProfileForm } from "@/components/staff/staff-profile-form";
import { StaffRoleForm } from "@/components/staff/staff-role-form";
import { getStaffFullName } from "@/lib/staff/types";
import { requireRole } from "@/lib/auth/server";
import { getStaffProfile } from "@/lib/staff/server";

export const instant = false;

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
    <div className="space-y-5">
      <StaffProfileForm profile={profile} backHref="/admin/staff" />
      <div className="mx-auto max-w-3xl">
        <StaffPasswordResetForm staffId={profile.id} username={profile.username} />
      </div>
      <StaffRoleForm profile={profile} />
      <div className="mx-auto flex max-w-3xl justify-end">
        <StaffDeleteButton
          staffId={profile.id}
          staffName={getStaffFullName(profile)}
          redirectTo="/admin/staff"
        />
      </div>
    </div>
  );
}
