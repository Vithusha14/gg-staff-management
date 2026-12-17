import type { Metadata } from "next";
import { TrainingWorkspace } from "@/components/training/training-workspace";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export const metadata: Metadata = { title: "Training Management | Global Guidance" };

export default async function HrTrainingPage() {
  const profile = await requireRole("hr_manager");
  return <TrainingWorkspace profile={profile} />;
}
