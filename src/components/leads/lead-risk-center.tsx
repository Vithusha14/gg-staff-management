import { connection } from "next/server";
import Link from "next/link";
import { AlertTriangle, CircleHelp } from "lucide-react";
import { z } from "zod";
import { clearLeadFlagAction, createLeadFlagAction } from "@/app/admin/leads/red-flags/actions";
import { EmptyState } from "@/components/dashboard/empty-state";
import { MetricCard } from "@/components/dashboard/metric-card";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { getStaffAssignees, isLeadWorkflowReady } from "@/lib/leads/server";
import { getAssigneeName, getLeadStatusLabel, leadSchema } from "@/lib/leads/types";
import { createClient } from "@/lib/supabase/server";

type SearchParams = Record<string, string | string[] | undefined>;

const leadFlagSchema = z.object({
  id: z.string().uuid(),
  lead_id: z.string().uuid(),
  reason: z.string(),
  flagged_by: z.string().uuid(),
  flagged_at: z.string(),
});

const leadFlagEventSchema = z.object({
  id: z.string().uuid(),
  lead_id: z.string().uuid(),
  actor_id: z.string().uuid().nullable(),
  event_type: z.enum(["flagged", "updated", "cleared"]),
  reason: z.string(),
  created_at: z.string(),
});

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

export async function LeadRiskCenter({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const search = first(searchParams.search).trim().slice(0, 100);
  const category = first(searchParams.category);
  const notice = first(searchParams.notice);
  const errorNotice = first(searchParams.error);
  if (!(await isLeadWorkflowReady())) {
    return <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Lead risk signals are unavailable until the database readiness check succeeds.</p>;
  }
  const supabase = await createClient();
  let leadQuery = supabase
    .from("leads")
    .select("id, student_name, student_email, student_phone, course_interest, source, status, notes, created_by, assigned_to, created_at, updated_at", { count: "exact" })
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
  const [followupResult, staffResult, flagsResult, flagEventsResult] = await Promise.all([
    leadIds.length
      ? supabase
          .from("lead_followups")
          .select("lead_id, created_at, next_followup_at")
          .in("lead_id", leadIds)
          .order("created_at", { ascending: false })
          .limit(5000)
      : Promise.resolve({ data: [], error: null }),
    getStaffAssignees(),
    leadIds.length
      ? supabase
          .from("lead_flags")
          .select("id, lead_id, reason, flagged_by, flagged_at")
          .in("lead_id", leadIds)
          .eq("is_active", true)
          .order("flagged_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    leadIds.length
      ? supabase
          .from("lead_flag_events")
          .select("id, lead_id, actor_id, event_type, reason, created_at")
          .in("lead_id", leadIds)
          .order("created_at", { ascending: false })
          .limit(1000)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (followupResult.error || !staffResult.ok) {
    console.error("Lead risk context query failed.", followupResult.error?.code ?? "staff_unavailable");
    return <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">Lead assignment or follow-up context could not be loaded.</p>;
  }
  const migrationErrorCodes = ["42P01", "42703", "PGRST204", "PGRST205"];
  const storageError = flagsResult.error ?? flagEventsResult.error;
  const flagsUnavailable = Boolean(
    storageError && migrationErrorCodes.includes(storageError.code ?? ""),
  );
  if (storageError && !flagsUnavailable) {
    console.error("Manual lead flag query failed.", storageError.code ?? "unknown");
    return <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">Manual lead flags could not be loaded.</p>;
  }
  if (flagsUnavailable) {
    console.error("Manual lead flag storage is unavailable.", flagsResult.error?.code ?? "missing_schema");
  }
  const parsedFlags = leadFlagSchema.array().safeParse(flagsResult.data ?? []);
  if (!flagsUnavailable && !parsedFlags.success) {
    console.error("Manual lead flags query returned invalid data.");
    return <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">Manual lead flags could not be loaded.</p>;
  }
  const activeFlags = flagsUnavailable ? [] : parsedFlags.success ? parsedFlags.data : [];
  const parsedFlagEvents = leadFlagEventSchema.array().safeParse(
    flagsUnavailable ? [] : flagEventsResult.data ?? [],
  );
  if (!parsedFlagEvents.success) {
    console.error("Manual lead flag history query returned invalid data.");
    return <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">Manual lead flag history could not be loaded.</p>;
  }
  const historyActorIds = [...new Set(parsedFlagEvents.data.flatMap((event) =>
    event.actor_id ? [event.actor_id] : [],
  ))];
  const { data: historyActors, error: historyActorsError } = historyActorIds.length
    ? await supabase
        .from("profiles")
        .select("id, first_name, last_name")
        .in("id", historyActorIds)
    : { data: [], error: null };
  if (historyActorsError) {
    console.error("Manual lead flag history actor lookup failed.", historyActorsError.code ?? "unknown");
    return <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">Manual lead flag history could not be loaded.</p>;
  }
  const historyActorNames = new Map((historyActors ?? []).map((actor) => [
    actor.id,
    [actor.first_name, actor.last_name].filter(Boolean).join(" ") || "Team member",
  ]));
  const flagHistoryByLead = new Map<string, z.infer<typeof leadFlagEventSchema>[]>();
  for (const event of parsedFlagEvents.data) {
    const history = flagHistoryByLead.get(event.lead_id) ?? [];
    history.push(event);
    flagHistoryByLead.set(event.lead_id, history);
  }
  const flagsByLead = new Map<string, z.infer<typeof leadFlagSchema>[]>();
  for (const flag of activeFlags) {
    const flags = flagsByLead.get(flag.lead_id) ?? [];
    flags.push(flag);
    flagsByLead.set(flag.lead_id, flags);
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
    const manualFlags = flagsByLead.get(lead.id) ?? [];
    const reasons = [
      pastDue ? "Scheduled follow-up date has passed" : "",
      missingContact ? "No email address or phone number recorded" : "",
      unassigned ? "Lead has no assigned Staff member" : "",
    ].filter(Boolean);
    const matchesCategory =
      !category ||
      (category === "past-due" && pastDue) ||
      (category === "missing-contact" && missingContact) ||
      (category === "unassigned" && unassigned) ||
      (category === "manual-flag" &&
        (manualFlags.length > 0 || flagHistoryByLead.has(lead.id)));
    return {
      lead,
      reasons,
      manualFlags,
      flagHistory: flagHistoryByLead.get(lead.id) ?? [],
      pastDue,
      missingContact,
      unassigned,
      matchesCategory,
      lastActivity: recent?.created_at ?? lead.updated_at ?? lead.created_at,
    };
  }).filter((item) =>
    (item.reasons.length > 0 || item.manualFlags.length > 0 || item.flagHistory.length > 0) &&
    item.matchesCategory,
  );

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
      manual: (flagsByLead.get(lead.id)?.length ?? 0) > 0,
    };
  });
  const pageFlags = signalsOnPage.filter((item) => item.pastDue || item.missingContact || item.unassigned || item.manual).length;
  const overdueCount = signalsOnPage.filter((item) => item.pastDue).length;
  const missingContactCount = signalsOnPage.filter((item) => item.missingContact).length;
  const unqualifiedCount = leads.filter((lead) => lead.status === "unqualified").length;

  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="Lead oversight" title="Red Flags" description="Rule-based review cues from saved contact details, assignments, and scheduled follow-up dates. These are operational signals, not AI predictions." />
      {notice === "flagged" || notice === "cleared" ? (
        <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {notice === "flagged" ? "Manual flag added." : "Manual flag cleared."}
        </p>
      ) : null}
      {errorNotice ? (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {errorNotice === "invalid" ? "Check the selected lead and flag reason, then try again." : "The manual flag could not be saved. Check that the lead flag migration is applied."}
        </p>
      ) : null}
      {flagsUnavailable ? (
        <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Manual flag storage is unavailable. Apply the lead flags migration to add and manage manual flags.
        </p>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <MetricCard label="Leads needing review" value={pageFlags} supportingText="Current page, derived from actual records" icon={AlertTriangle} tone="blue" />
        <MetricCard label="Past-due scheduled follow-ups" value={overdueCount} supportingText="Lead's latest recorded follow-up date is in the past" icon={AlertTriangle} tone="navy" />
        <MetricCard label="Missing contact details" value={missingContactCount} supportingText="No email and no phone recorded" icon={AlertTriangle} tone="cyan" />
        <MetricCard label="Unqualified leads" value={unqualifiedCount} supportingText="Actual database status; not a separate dropped status" icon={CircleHelp} tone="neutral" />
        <MetricCard label="Active manual flags" value={flagsUnavailable ? "-" : activeFlags.length} supportingText={flagsUnavailable ? "Migration required" : "Flags on the current page"} icon={AlertTriangle} tone="navy" />
      </div>
      {!flagsUnavailable && leads.length ? (
        <form action={createLeadFlagAction} className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-[minmax(12rem,1fr)_minmax(16rem,2fr)_auto] sm:items-end">
          <label className="text-xs font-semibold text-slate-600">Lead
            <select name="lead_id" required className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal text-slate-800">
              {leads.map((lead) => <option key={lead.id} value={lead.id}>{lead.student_name}</option>)}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-600">Manual flag reason
            <input name="reason" required maxLength={2000} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal text-slate-800" placeholder="Describe the issue that needs review" />
          </label>
          <button type="submit" className="rounded-lg bg-sky-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-900">Add flag</button>
        </form>
      ) : null}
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
            <option value="manual-flag">Manual flag</option>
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
              {signals.map(({ lead, reasons, manualFlags, flagHistory, pastDue, lastActivity }) => (
                <tr key={lead.id}>
                  <td className="px-5 py-4"><p className="font-semibold text-slate-900">{lead.student_name}</p><p className="mt-1 text-xs text-slate-500">{lead.course_interest || "Course not specified"}</p></td>
                  <td className="px-5 py-4 text-slate-600">{getLeadStatusLabel(lead.status)}</td>
                  <td className="px-5 py-4 text-slate-600">{lead.assigned_to ? getAssigneeName(staffById.get(lead.assigned_to) ?? null) : "Unassigned"}</td>
                  <td className="px-5 py-4">
                    <div className="flex flex-wrap gap-1">{reasons.map((reason) => <span key={reason} className={`rounded-full px-2 py-1 text-xs font-semibold ${pastDue && reason.includes("date") ? "bg-amber-100 text-amber-900" : "bg-slate-100 text-slate-700"}`}>{reason}</span>)}</div>
                    <div className="mt-2 space-y-2">
                      {manualFlags.map((flag) => (
                        <form key={flag.id} action={clearLeadFlagAction} className="flex items-start justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-2 py-2">
                          <span className="text-xs font-medium text-red-900">Manual flag: {flag.reason}</span>
                          <input type="hidden" name="flag_id" value={flag.id} />
                          <button type="submit" className="shrink-0 text-xs font-bold text-red-800 underline">Clear</button>
                        </form>
                      ))}
                    </div>
                    {flagHistory.length ? (
                      <details className="mt-2 text-xs text-slate-600">
                        <summary className="cursor-pointer font-semibold">Manual flag history ({flagHistory.length})</summary>
                        <ul className="mt-2 space-y-1.5">
                          {flagHistory.slice(0, 5).map((event) => (
                            <li key={event.id}>
                              <span className="font-semibold capitalize">{event.event_type}</span>
                              {" by "}{historyActorNames.get(event.actor_id ?? "") ?? "Former team member"}
                              {" · "}{new Date(event.created_at).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })}
                              {": "}{event.reason}
                            </li>
                          ))}
                        </ul>
                      </details>
                    ) : null}
                  </td>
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
