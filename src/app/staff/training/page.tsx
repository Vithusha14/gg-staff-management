import type { Metadata } from "next";
import { TrainingWorkspace } from "@/components/training/training-workspace";
import { requireEmployee } from "@/lib/auth/server";

export const instant = false;

export const metadata: Metadata = { title: "Training | Global Guidance" };

export default async function StaffTrainingPage() {
  const profile = await requireEmployee();
  return <TrainingWorkspace profile={profile} />;
}
