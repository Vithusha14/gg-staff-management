import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { EditUniversityForm } from "@/components/admin/phase5-forms";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Edit University | Global Guidance" };

export default async function AdminUniversityDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireRole("admin");
  const { id } = await params;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("universities")
    .select(
      "id, name, short_code, country, city, campuses, institution_type, ranking, website, status, direct_partner, partner_contact, ielts_waiver_policy, moi_acceptance, english_test_requirements, available_intakes, application_deadlines, commission_rate, commission_terms, payment_terms",
    )
    .eq("id", id)
    .maybeSingle();

  if (error || !data) notFound();

  const courses = await supabase
    .from("courses")
    .select("id, course_name, level, intake_status")
    .eq("university_id", id)
    .order("course_name");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SectionHeading
          eyebrow="Universities"
          title={data.name}
          description="Edit master record and commission terms."
        />
        <Link href="/admin/universities" className="text-sm font-semibold text-sky-800 hover:underline">
          Back to list
        </Link>
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <EditUniversityForm
          university={{
            id: String(data.id),
            name: String(data.name),
            short_code: data.short_code ?? null,
            country: data.country ?? null,
            city: data.city ?? null,
            campuses: data.campuses ?? null,
            institution_type: data.institution_type ?? null,
            ranking: data.ranking ?? null,
            website: data.website ?? null,
            status: String(data.status),
            direct_partner: Boolean(data.direct_partner),
            partner_contact: data.partner_contact ?? null,
            ielts_waiver_policy: data.ielts_waiver_policy ?? null,
            moi_acceptance: data.moi_acceptance ?? null,
            english_test_requirements: data.english_test_requirements ?? null,
            available_intakes: data.available_intakes ?? null,
            application_deadlines: data.application_deadlines ?? null,
            commission_rate: data.commission_rate == null ? null : Number(data.commission_rate),
            commission_terms: data.commission_terms ?? null,
            payment_terms: data.payment_terms ?? null,
          }}
        />
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900">Courses at this university</h3>
          {courses.error ? (
            <p className="mt-3 text-sm text-slate-500">Courses table not ready.</p>
          ) : (courses.data ?? []).length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">
              No courses yet.{" "}
              <Link href="/admin/courses" className="font-semibold text-sky-800 hover:underline">
                Add courses
              </Link>
            </p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {(courses.data ?? []).map((c) => (
                <li key={String(c.id)} className="flex justify-between gap-3 border-b border-slate-100 py-2">
                  <span>{String(c.course_name)}</span>
                  <span className="text-xs capitalize text-slate-500">
                    {String(c.level)} · {String(c.intake_status)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
