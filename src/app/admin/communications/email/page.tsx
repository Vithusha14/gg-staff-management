import type { Metadata } from "next";
import { EmailPage } from "@/components/comms/email-page";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export const metadata: Metadata = { title: "Email | Admin" };

export default async function AdminEmailPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const profile = await requireRole("admin");
  return <EmailPage profile={profile} searchParams={searchParams} />;
}
