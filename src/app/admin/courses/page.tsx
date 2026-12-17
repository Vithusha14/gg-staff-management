import type { Metadata } from "next";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { CreateCourseForm } from "@/components/admin/phase5-forms";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Courses | Global Guidance" };

export default async function AdminCoursesPage() {
  await requireRole("admin");
  const supabase = await createClient();
  const [courses, universities, portals] = await Promise.all([
    supabase
      .from("courses")
      .select(
        "id, course_name, level, intakes, tuition_fee, currency, intake_status, universities(name)",
      )
      .order("course_name")
      .limit(200),
    supabase.from("universities").select("id, name").order("name"),
    supabase.from("application_portals").select("id, portal_code, full_name").order("portal_code"),
  ]);

  const uniOptions = (universities.data ?? []).map((u) => ({
    id: String(u.id),
    label: String(u.name),
  }));
  const portalOptions = (portals.data ?? []).map((p) => ({
    id: String(p.id),
    label: `${p.portal_code} — ${p.full_name}`,
  }));

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Masters"
        title="Courses"
        description="Course master linked to universities and application portals. Course Finder prefers these when present."
      />
      {courses.error || universities.error ? (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          Apply migration <code className="font-mono text-xs">20261215190000_universities_courses_applications_finance.sql</code>.
        </p>
      ) : null}
      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <CreateCourseForm universities={uniOptions} portals={portalOptions} />
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                <th className="px-4 py-3">Course</th>
                <th className="px-4 py-3">University</th>
                <th className="px-4 py-3">Level</th>
                <th className="px-4 py-3">Fee</th>
                <th className="px-4 py-3">Intake</th>
              </tr>
            </thead>
            <tbody>
              {(courses.data ?? []).length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    No courses yet.
                  </td>
                </tr>
              ) : (
                (courses.data ?? []).map((row) => {
                  const uni = row.universities as { name?: string } | null;
                  return (
                    <tr key={String(row.id)} className="border-b border-slate-100">
                      <td className="px-4 py-3 font-medium">{String(row.course_name)}</td>
                      <td className="px-4 py-3 text-slate-600">{uni?.name ?? "—"}</td>
                      <td className="px-4 py-3">{String(row.level)}</td>
                      <td className="px-4 py-3 tabular-nums">
                        {row.tuition_fee == null
                          ? "—"
                          : `${row.currency ?? ""} ${Number(row.tuition_fee).toLocaleString()}`}
                      </td>
                      <td className="px-4 py-3 capitalize">{String(row.intake_status)}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
