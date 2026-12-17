import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PermissionMatrixForm } from "@/components/positions/permission-matrix-form";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requireRole } from "@/lib/auth/server";
import { listPositionPermissions } from "@/lib/positions/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Position Permissions | Global Guidance",
};

export default async function AdminPositionPermissionsPage() {
  await requireRole("admin");
  const { rows, error } = await listPositionPermissions();

  return (
    <div className="space-y-6">
      <Link
        href="/admin/positions"
        className="inline-flex items-center gap-2 text-sm font-semibold text-sky-800 hover:text-sky-950 dark:text-sky-300"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Back to positions
      </Link>
      <SectionHeading
        eyebrow="Super Admin"
        title="Permission matrix"
        description="Configure View, Create, Edit, Delete, Approve, Export and Manage per position and module. Enforced in server checks; Admin role always bypasses."
      />
      <PermissionMatrixForm initialRows={rows} loadError={error} />
    </div>
  );
}
