import type { Metadata } from "next";
import { TrainingWorkspace } from "@/components/training/training-workspace";
import { requireRole } from "@/lib/auth/server";

export const metadata: Metadata = { title: "Training | Global Guidance" };

export default async function StaffTrainingPage() {
  const profile = await requireRole("staff");
  return <TrainingWorkspace profile={profile} />;
}
