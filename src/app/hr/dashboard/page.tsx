import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/server";

export const metadata: Metadata = {
  title: "HR Dashboard | Global Guidance",
};

export default async function HrDashboardPage() {
  await requireRole("hr_manager");

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <p className="text-sm font-semibold uppercase tracking-[0.14em] text-sky-700">
        People operations
      </p>
      <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
        HR Manager Dashboard
      </h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600 sm:text-base">
        Your secure Global Guidance HR workspace is ready.
      </p>
    </section>
  );
}
