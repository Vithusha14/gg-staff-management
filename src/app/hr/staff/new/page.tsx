import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Create Staff Account | Global Guidance",
};

export default async function HrInviteStaffPage() {
  await requireRole("hr_manager");
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <h1 className="text-xl font-bold text-slate-900">Staff login credentials</h1>
      <p className="mt-2 text-sm leading-6 text-slate-600">
        Only Admin can create an employee username and password. Ask Admin to create the account and share the credentials privately.
      </p>
    </section>
  );
}
