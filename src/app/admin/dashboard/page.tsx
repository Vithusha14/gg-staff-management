import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/server";

export const metadata: Metadata = {
  title: "Admin Dashboard | Global Guidance",
};

export default async function AdminDashboardPage() {
  await requireRole("admin");

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <p className="text-sm font-semibold uppercase tracking-[0.14em] text-sky-700">
        Admin workspace
      </p>
      <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
        Admin Dashboard
      </h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600 sm:text-base">
        Your secure Global Guidance management workspace is ready.
      </p>
    </section>
  );
}
