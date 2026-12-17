import { redirect } from "next/navigation";
import { commonModulePaths, requirePosition } from "@/lib/positions/access";

export const instant = false;

/** Training lives in the shared Training module; this legacy route forwards to it. */
export default async function AdmissionsTrainingPage() {
  const profile = await requirePosition(["head_admissions_hr"]);
  redirect(commonModulePaths(profile.role).training);
}
