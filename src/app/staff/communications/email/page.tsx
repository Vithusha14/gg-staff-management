import type { Metadata } from "next";
import { EmailPage } from "@/components/comms/email-page";
import { requireEmployee } from "@/lib/auth/server";

export const instant = false;

export const metadata: Metadata = { title: "Email | Global Guidance" };

export default async function StaffEmailPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const profile = await requireEmployee();
  return <EmailPage profile={profile} searchParams={searchParams} />;
}
