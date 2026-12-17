import type { Metadata } from "next";
import Link from "next/link";
import { SectionHeading } from "@/components/dashboard/section-heading";
import {
  CreateStudentApplicationForm,
  UpdateApplicationStatusForm,
} from "@/components/admin/phase5-forms";

import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Student Applications | Global Guidance" };

export default async function AdminStudentApplicationsPage() {
  await requireRole("admin");
  const supabase = await createClient();
  const [apps, universities, courses, portals] = await Promise.all([
    supabase
      .from("student_applications")
      .select(
        "id, application_number, student_name, university_name, course_name, intake, application_status, submission_date, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.from("universities").select("id, name").order("name"),
    supabase.from("courses").select("id, course_name").order("course_name").limit(300),
    supabase.from("application_portals").select("id, portal_code, full_name").order("portal_code"),
  ]);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Applications"
        title="Student applications"
        description="Full status workflow (draft → enrolled). Legacy Admissions table remains unchanged."
      />
      <p className="text-sm text-slate-600">
        Existing admissions records stay at{" "}
        <Link href="/admin/admissions" className="font-semibold text-sky-800 hover:underline">
          /admin/admissions
        </Link>
        . Use this module for multi-application tracking per student.
      </p>
      {apps.error ? (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          Apply migration <code className="font-mono text-xs">20261215190000_universities_courses_applications_finance.sql</code>{" "}
          ({apps.error.message}).
        </p>
      ) : null}
      <div className="grid gap-5 lg:grid-cols-[0.85fr_1.15fr]">
        <CreateStudentApplicationForm
          universities={(universities.data ?? []).map((u) => ({
            id: String(u.id),
            label: String(u.name),
          }))}
          courses={(courses.data ?? []).map((c) => ({
            id: String(c.id),
            label: String(c.course_name),
          }))}
          portals={(portals.data ?? []).map((p) => ({
            id: String(p.id),
            label: `${p.portal_code} — ${p.full_name}`,
          }))}
        />
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[48rem] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                <th className="px-4 py-3">App #</th>
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">Programme</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {(apps.data ?? []).length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                    No student applications yet.
                  </td>
                </tr>
              ) : (
                (apps.data ?? []).map((row) => (
                  <tr key={String(row.id)} className="border-b border-slate-100 align-top">
                    <td className="px-4 py-3 font-mono text-xs">{String(row.application_number)}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{String(row.student_name)}</p>
                      <p className="text-xs text-slate-500">{String(row.intake ?? "—")}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      <p>{String(row.course_name ?? "—")}</p>
                      <p className="text-xs">{String(row.university_name ?? "")}</p>
                    </td>
                    <td className="px-4 py-3">
                      <UpdateApplicationStatusForm
                        id={String(row.id)}
                        currentStatus={String(row.application_status)}
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
