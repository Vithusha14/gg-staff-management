import { connection } from "next/server";
import Link from "next/link";
import { AlertTriangle, CircleHelp } from "lucide-react";
import { EmptyState } from "@/components/dashboard/empty-state";
import { MetricCard } from "@/components/dashboard/metric-card";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { getStaffAssignees, isLeadWorkflowReady } from "@/lib/leads/server";
import { getAssigneeName, getLeadStatusLabel, leadSchema } from "@/lib/leads/types";
import { createClient } from "@/lib/supabase/server";

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

export async function LeadRiskCenter({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const search = first(searchParams.search).trim().slice(0, 100);
  const category = first(searchParams.category);
  if (!(await isLeadWorkflowReady())) {
    return <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Lead risk signals are unavailable until the database readiness check succeeds.</p>;
  }
  const supabase = await createClient();
  let leadQuery = supabase
    .from("leads")
    .select("id, student_name, student_email, student_phone, course_interest, destination_country, source, status, notes, created_by, assigned_to, created_at, updated_at", { count: "exact" })
    .order("updated_at", { ascending: false })
    .limit(200);
  if (search) {
    const safeSearch = search.replace(/[^\p{L}\p{N}\s@+._-]/gu, " ");
    const pattern = `*${safeSearch}*`;
    leadQuery = leadQuery.or(`student_name.ilike.${pattern},student_email.ilike.${pattern},student_phone.ilike.${pattern},course_interest.ilike.${pattern}`);
  }
  const { data: leadData, error: leadError, count } = await leadQuery;
  const parsedLeads = leadSchema.array().safeParse(leadData ?? []);
  if (leadError || !parsedLeads.success) {
    console.error("Lead risk signals query failed.", leadError?.code ?? "invalid_data");
    return <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">Lead risk signals could not be loaded.</p>;
  }

  const leads = parsedLeads.data;
  const leadIds = leads.map((lead) => lead.id);
  const [followupResult, staffResult] = await Promise.all([
    leadIds.length
      ? supabase
          .from("lead_followups")
          .select("lead_id, created_at, next_followup_at")
          .in("lead_id", leadIds)
          .order("created_at", { ascending: false })
          .limit(5000)
      : Promise.resolve({ data: [], error: null }),
    getStaffAssignees(),
  ]);
  if (followupResult.error || !staffResult.ok) {
    console.error("Lead risk context query failed.", followupResult.error?.code ?? "staff_unavailable");
    return <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">Lead assignment or follow-up context could not be loaded.</p>;
  }

  const latestFollowup = new Map<string, { created_at: string; next_followup_at: string | null }>();
  for (const item of followupResult.data ?? []) {
    if (!latestFollowup.has(item.lead_id)) {
      latestFollowup.set(item.lead_id, item);
    }
  }
  const staffById = new Map(staffResult.staff.map((person) => [person.id, person]));
  const now = new Date();
  const signals = leads.map((lead) => {
    const recent = latestFollowup.get(lead.id);
    const pastDue =
      Boolean(recent?.next_followup_at) &&
      new Date(recent!.next_followup_at!).getTime() < now.getTime() &&
      !["converted", "unqualified"].includes(lead.status);
    const missingContact = !lead.student_email && !lead.student_phone;
    const unassigned = !lead.assigned_to;
    const reasons = [
      pastDue ? "Scheduled follow-up date has passed" : "",
      missingContact ? "No email address or phone number recorded" : "",
      unassigned ? "Lead has no assigned Staff member" : "",
    ].filter(Boolean);
    const matchesCategory =
      !category ||
      (category === "past-due" && pastDue) ||
      (category === "missing-contact" && missingContact) ||
      (category === "unassigned" && unassigned);
    return {
      lead,
      reasons,
      pastDue,
      missingContact,
      unassigned,
      matchesCategory,
      lastActivity: recent?.created_at ?? lead.updated_at ?? lead.created_at,
    };
  }).filter((item) => item.reasons.length > 0 && item.matchesCategory);

  const signalsOnPage = leads.map((lead) => {
    const recent = latestFollowup.get(lead.id);
    const pastDue =
      Boolean(recent?.next_followup_at) &&
      new Date(recent!.next_followup_at!).getTime() < now.getTime() &&
      !["converted", "unqualified"].includes(lead.status);
    return {
      pastDue,
      missingContact: !lead.student_email && !lead.student_phone,
      unassigned: !lead.assigned_to,
    };
  });
  const pageFlags = signalsOnPage.filter((item) => item.pastDue || item.missingContact || item.unassigned).length;
  const overdueCount = signalsOnPage.filter((item) => item.pastDue).length;
  const missingContactCount = signalsOnPage.filter((item) => item.missingContact).length;
  const unqualifiedCount = leads.filter((lead) => lead.status === "unqualified").length;

  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="Lead oversight" title="Red Flags" description="Rule-based review cues from saved contact details, assignments, and scheduled follow-up dates. These are operational signals, not AI predictions." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Leads needing review" value={pageFlags} supportingText="Current page, derived from actual records" icon={AlertTriangle} tone="blue" />
        <MetricCard label="Past-due scheduled follow-ups" value={overdueCount} supportingText="Lead's latest recorded follow-up date is in the past" icon={AlertTriangle} tone="navy" />
        <MetricCard label="Missing contact details" value={missingContactCount} supportingText="No email and no phone recorded" icon={AlertTriangle} tone="cyan" />
        <MetricCard label="Unqualified leads" value={unqualifiedCount} supportingText="Actual database status; not a separate dropped status" icon={CircleHelp} tone="neutral" />
      </div>
      <div className="rounded-xl border border-sky-100 bg-sky-50 px-4 py-3 text-sm text-sky-950">
        Manual flags and visa/CAS/IELTS risk data are not present in the current schema. No such flags or risk predictions are fabricated.
      </div>
      <form method="get" className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-[1fr_240px_auto]">
        <label className="text-xs font-semibold text-slate-600">Search leads
          <input name="search" type="search" maxLength={100} defaultValue={search} placeholder="Student, email, phone or course" className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal text-slate-800" />
        </label>
        <label className="text-xs font-semibold text-slate-600">Signal
          <select name="category" defaultValue={category} className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal text-slate-800">
            <option value="">All available signals</option>
            <option value="past-due">Past-due follow-up</option>
            <option value="missing-contact">Missing contact information</option>
            <option value="unassigned">Unassigned lead</option>
          </select>
        </label>
        <button type="submit" className="self-end rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700">Apply</button>
      </form>
      {leads.length === 0 || signals.length === 0 ? (
        <EmptyState title={search || category ? "No matching risk signals" : "No derived risk signals"} description="Signals appear only when the corresponding database data supports them." />
      ) : (
        <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr><th className="px-5 py-3">Student</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Assigned Staff</th><th className="px-5 py-3">Risk signal and reason</th><th className="px-5 py-3">Last activity</th><th className="px-5 py-3"></th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {signals.map(({ lead, reasons, pastDue, lastActivity }) => (
                <tr key={lead.id}>
                  <td className="px-5 py-4"><p className="font-semibold text-slate-900">{lead.student_name}</p><p className="mt-1 text-xs text-slate-500">{lead.course_interest || "Course not specified"}</p></td>
                  <td className="px-5 py-4 text-slate-600">{getLeadStatusLabel(lead.status)}</td>
                  <td className="px-5 py-4 text-slate-600">{lead.assigned_to ? getAssigneeName(staffById.get(lead.assigned_to) ?? null) : "Unassigned"}</td>
                  <td className="px-5 py-4"><div className="flex flex-wrap gap-1">{reasons.map((reason) => <span key={reason} className={`rounded-full px-2 py-1 text-xs font-semibold ${pastDue && reason.includes("date") ? "bg-amber-100 text-amber-900" : "bg-slate-100 text-slate-700"}`}>{reason}</span>)}</div></td>
                  <td className="px-5 py-4 text-xs text-slate-600">{new Date(lastActivity).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })}</td>
                  <td className="px-5 py-4 text-right"><Link href={`/admin/leads/${lead.id}`} className="font-bold text-sky-800 hover:text-sky-950">Open</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">Showing at most 200 leads (of {count ?? 0}); open a lead profile for its recorded follow-up timeline.</p>
        </section>
      )}
    </div>
  );
}
