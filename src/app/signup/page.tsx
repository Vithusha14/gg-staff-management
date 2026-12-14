import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { StudentSignupForm } from "@/components/auth/student-signup-form";
import { getCurrentProfile } from "@/lib/auth/server";
import { getDashboardPath } from "@/lib/auth/types";

export const metadata: Metadata = {
  title: "Student Sign Up | Global Guidance",
  description: "Create a Student Portal account with Global Guidance.",
};

export const instant = false;

export default async function StudentSignupPage() {
  const result = await getCurrentProfile();
  if (result.status === "authenticated") {
    redirect(getDashboardPath(result.profile.role));
  }
  return <StudentSignupForm />;
}
