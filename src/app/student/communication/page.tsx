import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export default async function StudentCommunicationPage() {
  await requireRole("student");
  redirect("/workspace/team-chat");
}
