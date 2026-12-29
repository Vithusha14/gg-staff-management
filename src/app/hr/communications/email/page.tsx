import type { Metadata } from "next";
import { EmailPage } from "@/components/comms/email-page";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export const metadata: Metadata = { title: "Email | HR" };

export default async function HrEmailPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const profile = await requireRole("hr_manager");
  return <EmailPage profile={profile} searchParams={searchParams} />;
}
