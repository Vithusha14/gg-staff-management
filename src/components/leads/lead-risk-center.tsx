import { connection } from "next/server";
import Link from "next/link";
import { Eye, Flag, Phone, RefreshCw } from "lucide-react";
import { z } from "zod";
import { clearLeadFlagAction, createLeadFlagAction } from "@/app/admin/leads/red-flags/actions";
import { RedFlagsExportButton } from "@/components/leads/red-flags-export-button";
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

type FlagKey = "manual" | "dropped" | "no-contact" | "overdue";

const FLAG_META: Record<FlagKey, { label: string; badge: string }> = {
  manual: {
    label: "Manual Flag",
    badge: "border-red-500/50 bg-red-500/10 text-red-400",
  },
  dropped: {
    label: "Dropped",
    badge: "border-red-500/30 bg-red-500/10 text-red-400/80",
  },
  "no-contact": {
    label: "No Contact",
    badge: "border-amber-500/50 bg-amber-500/10 text-amber-400",
  },
  overdue: {
    label: "Overdue Follow-up",
    badge: "border-orange-500/50 bg-orange-500/10 text-orange-400",
  },
};

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

function ErrorBox({ message }: { message: string }) {
  return (
    <p role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
      {message}
    </p>
  );
}

export async function LeadRiskCenter({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const search = first(searchParams.search).trim().slice(0, 100);
  const category = first(searchParams.category);
  const notice = first(searchParams.notice);
  const errorNotice = first(searchParams.error);

  if (!(await isLeadWorkflowReady())) {
    return <ErrorBox message="Lead risk signals are unavailable until the database readiness check succeeds." />;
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
  const { data: leadData, error: leadError } = await leadQuery;
  const parsedLeads = leadSchema.array().safeParse(leadData ?? []);
  if (leadError || !parsedLeads.success) {
    console.error("Lead risk signals query failed.", leadError?.code ?? "invalid_data");
    return <ErrorBox message="Lead risk signals could not be loaded." />;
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
    return <ErrorBox message="Lead assignment or follow-up context could not be loaded." />;
  }

  const migrationErrorCodes = ["42P01", "42703", "PGRST204", "PGRST205"];
  const storageError = flagsResult.error ?? flagEventsResult.error;
  const flagsUnavailable = Boolean(storageError && migrationErrorCodes.includes(storageError.code ?? ""));
  if (storageError && !flagsUnavailable) {
    console.error("Manual lead flag query failed.", storageError.code ?? "unknown");
    return <ErrorBox message="Manual lead flags could not be loaded." />;
  }
  if (flagsUnavailable) {
    console.error("Manual lead flag storage is unavailable.", flagsResult.error?.code ?? "missing_schema");
  }

  const parsedFlags = leadFlagSchema.array().safeParse(flagsResult.data ?? []);
  if (!flagsUnavailable && !parsedFlags.success) {
    console.error("Manual lead flags query returned invalid data.");
    return <ErrorBox message="Manual lead flags could not be loaded." />;
  }
  const activeFlags = flagsUnavailable ? [] : parsedFlags.success ? parsedFlags.data : [];

  const parsedFlagEvents = leadFlagEventSchema.array().safeParse(flagsUnavailable ? [] : flagEventsResult.data ?? []);
  if (!parsedFlagEvents.success) {
    console.error("Manual lead flag history query returned invalid data.");
    return <ErrorBox message="Manual lead flag history could not be loaded." />;
  }

  const historyActorIds = [
    ...new Set(parsedFlagEvents.data.flatMap((event) => (event.actor_id ? [event.actor_id] : []))),
  ];
  const { data: historyActors, error: historyActorsError } = historyActorIds.length
    ? await supabase.from("profiles").select("id, first_name, last_name").in("id", historyActorIds)
    : { data: [], error: null };
  if (historyActorsError) {
    console.error("Manual lead flag history actor lookup failed.", historyActorsError.code ?? "unknown");
    return <ErrorBox message="Manual lead flag history could not be loaded." />;
  }
  const historyActorNames = new Map(
    (historyActors ?? []).map((actor) => [
      actor.id,
      [actor.first_name, actor.last_name].filter(Boolean).join(" ") || "Team member",
    ]),
  );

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
    if (!latestFollowup.has(item.lead_id)) latestFollowup.set(item.lead_id, item);
  }
  const staffById = new Map(staffResult.staff.map((person) => [person.id, person]));
  const now = Date.now();

  // ---- Build rows (Unassigned signal removed) ----
  const allRows = leads.map((lead) => {
    const recent = latestFollowup.get(lead.id);
    const manualFlags = flagsByLead.get(lead.id) ?? [];
    const dropped = lead.status === "unqualified";
    const noContact = !lead.student_email && !lead.student_phone;
    const overdue =
      Boolean(recent?.next_followup_at) &&
      new Date(recent!.next_followup_at!).getTime() < now &&
      !["converted", "unqualified"].includes(lead.status);

    const flags: FlagKey[] = [];
    const reasons: { title: string; detail: string }[] = [];
    if (manualFlags.length) {
      flags.push("manual");
      for (const flag of manualFlags) reasons.push({ title: "Manual Flag", detail: flag.reason });
    }
    if (dropped) {
      flags.push("dropped");
      reasons.push({ title: "Dropped", detail: "Lead has dropped/refused" });
    }
    if (noContact) {
      flags.push("no-contact");
      reasons.push({ title: "No Contact", detail: "No email or phone number on file" });
    }
    if (overdue) {
      flags.push("overdue");
      reasons.push({ title: "Overdue Follow-up", detail: "Scheduled follow-up date has passed" });
    }

    return {
      lead,
      flags,
      reasons,
      manualFlags,
      flagHistory: flagHistoryByLead.get(lead.id) ?? [],
      lastActivity: recent?.created_at ?? lead.updated_at ?? lead.created_at,
    };
  });

  const flaggedRows = allRows.filter((row) => row.flags.length > 0 || row.flagHistory.length > 0);
  const counts = {
    flagged: allRows.filter((row) => row.flags.length > 0).length,
    manual: allRows.filter((row) => row.flags.includes("manual")).length,
    dropped: allRows.filter((row) => row.flags.includes("dropped")).length,
    overdue: allRows.filter((row) => row.flags.includes("overdue")).length,
    noContact: allRows.filter((row) => row.flags.includes("no-contact")).length,
  };

  const rows = flaggedRows.filter((row) => {
    if (!category) return true;
    if (category === "manual-flag") return row.flags.includes("manual") || row.flagHistory.length > 0;
    if (category === "dropped") return row.flags.includes("dropped");
    if (category === "no-contact") return row.flags.includes("no-contact");
    if (category === "overdue") return row.flags.includes("overdue");
    return true;
  });

  const cards = [
    { label: "Flagged Leads", value: counts.flagged, accent: "border-t-pink-500" },
    { label: "Manual", value: flagsUnavailable ? "-" : counts.manual, accent: "border-t-red-500" },
    { label: "Dropped", value: counts.dropped, accent: "border-t-orange-400" },
    { label: "Overdue Follow-up", value: counts.overdue, accent: "border-t-pink-500" },
    { label: "No Contact", value: counts.noContact, accent: "border-t-amber-400" },
  ];

  const inputClass =
    "h-9 rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm text-slate-100 placeholder:text-slate-500";

  return (
    <div className="lead-workspace space-y-5" data-lead-workspace="red-flags">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold text-slate-100">
            <Flag aria-hidden="true" className="size-5 fill-red-500 text-red-500" />
            Red Flags
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Auto-detected risk on leads + manual flags from your team
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/admin/leads/red-flags"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-bold text-slate-100 hover:bg-slate-800"
          >
            <RefreshCw aria-hidden="true" className="size-4" />
            Refresh
          </Link>
          <RedFlagsExportButton />
        </div>
      </div>

      {/* Notices */}
      {notice === "flagged" || notice === "cleared" ? (
        <p role="status" className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
          {notice === "flagged" ? "Manual flag added." : "Manual flag cleared."}
        </p>
      ) : null}
      {errorNotice ? (
        <ErrorBox
          message={
            errorNotice === "invalid"
              ? "Check the selected lead and flag reason, then try again."
              : "The manual flag could not be saved. Check that the lead flag migration is applied."
          }
        />
      ) : null}
      {flagsUnavailable ? (
        <p role="alert" className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-300">
          Manual flag storage is unavailable. Apply the lead flags migration to add and manage manual flags.
        </p>
      ) : null}

      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {cards.map((card) => (
          <div key={card.label} className={`rounded-xl border border-t-2 border-slate-700 bg-slate-900 p-4 ${card.accent}`}>
            <p className="text-2xl font-bold text-slate-100">{card.value}</p>
            <p className="mt-1 text-xs text-slate-400">{card.label}</p>
          </div>
        ))}
      </div>

      {/* Filters */}
      <form method="get" className="flex flex-wrap items-end gap-2 print:hidden">
        <input
          name="search"
          type="search"
          maxLength={100}
          defaultValue={search}
          placeholder="Search student, email, phone or course"
          className={`${inputClass} w-full sm:w-72`}
        />
        <select name="category" defaultValue={category} className={inputClass}>
          <option value="">All flags</option>
          <option value="manual-flag">Manual flag</option>
          <option value="dropped">Dropped</option>
          <option value="no-contact">No contact</option>
          <option value="overdue">Overdue follow-up</option>
        </select>
        <button type="submit" className="h-9 rounded-lg border border-slate-700 bg-slate-900 px-4 text-xs font-bold text-slate-100 hover:bg-slate-800">
          Apply
        </button>
        {search || category ? (
          <Link href="/admin/leads/red-flags" className="h-9 content-center px-2 text-xs font-semibold text-slate-400 hover:text-slate-200">
            Reset
          </Link>
        ) : null}
      </form>

      {/* Table */}
      {rows.length === 0 ? (
        <div className="rounded-xl border border-slate-700 bg-slate-900 p-8 text-center">
          <p className="text-sm font-semibold text-slate-100">
            {search || category ? "No matching red flags" : "No red flags right now"}
          </p>
          <p className="mt-1 text-xs text-slate-400">Flags appear only when the lead data supports them.</p>
        </div>
      ) : (
        <section className="overflow-x-auto rounded-xl border border-slate-700 bg-slate-900">
          <table className="w-full min-w-[960px] text-left text-sm">
            <thead className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr className="border-b border-slate-800">
                <th className="px-5 py-3">Student</th>
                <th className="px-3 py-3">ID</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Counsellor</th>
                <th className="px-3 py-3">Red Flags</th>
                <th className="px-3 py-3">Reason</th>
                <th className="px-5 py-3 text-right print:hidden">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {rows.map(({ lead, flags, reasons, manualFlags, flagHistory, lastActivity }) => {
                const shortId = `GG-L-${lead.id.slice(0, 6).toUpperCase()}`;
                const isDropped = lead.status === "unqualified";
                return (
                  <tr key={lead.id} className="align-top hover:bg-slate-800/40">
                    <td className="px-5 py-4">
                      <p className="font-bold text-slate-100">{lead.student_name}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">{lead.course_interest || "Course not specified"}</p>
                    </td>
                    <td className="px-3 py-4">
                      <Link href={`/admin/leads/${lead.id}`} className="font-mono text-xs font-semibold text-indigo-400 hover:text-indigo-300">
                        {shortId}
                      </Link>
                    </td>
                    <td className="px-3 py-4">
                      <span
                        className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          isDropped
                            ? "border-red-500/40 bg-red-500/10 text-red-400"
                            : "border-slate-600 bg-slate-800 text-slate-300"
                        }`}
                      >
                        {getLeadStatusLabel(lead.status)}
                      </span>
                    </td>
                    <td className="px-3 py-4 text-slate-300">
                      {lead.assigned_to ? getAssigneeName(staffById.get(lead.assigned_to) ?? null) : "—"}
                    </td>
                    <td className="px-3 py-4">
                      <div className="flex flex-wrap gap-1.5">
                        {flags.length ? (
                          flags.map((key) => (
                            <span
                              key={key}
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold ${FLAG_META[key].badge}`}
                            >
                              <Flag aria-hidden="true" className="size-3 fill-current" />
                              {FLAG_META[key].label}
                            </span>
                          ))
                        ) : (
                          <span className="text-[11px] text-slate-500">Flag cleared</span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-4 text-xs text-slate-300">
                      {reasons.length ? (
                        <ul className="space-y-1">
                          {reasons.map((reason, index) => (
                            <li key={`${reason.title}-${index}`}>
                              • {reason.title} – {reason.detail}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      <p className="mt-2 text-[11px] text-slate-500">
                        Last activity: {new Date(lastActivity).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })}
                      </p>
                      {flagHistory.length ? (
                        <details className="mt-2 text-[11px] text-slate-400">
                          <summary className="cursor-pointer font-semibold">Flag history ({flagHistory.length})</summary>
                          <ul className="mt-1.5 space-y-1">
                            {flagHistory.slice(0, 5).map((event) => (
                              <li key={event.id}>
                                <span className="font-semibold capitalize">{event.event_type}</span>
                                {" by "}
                                {historyActorNames.get(event.actor_id ?? "") ?? "Former team member"}
                                {" · "}
                                {new Date(event.created_at).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })}
                                {": "}
                                {event.reason}
                              </li>
                            ))}
                          </ul>
                        </details>
                      ) : null}
                    </td>
                    <td className="px-5 py-4 print:hidden">
                      <div className="flex items-center justify-end gap-1.5">
                        <Link
                          href={`/admin/leads/${lead.id}`}
                          aria-label={`View ${lead.student_name}`}
                          title="View lead"
                          className="grid size-8 place-items-center rounded-lg border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                        >
                          <Eye aria-hidden="true" className="size-4" />
                        </Link>
                        {lead.student_phone ? (
                          <a
                            href={`tel:${lead.student_phone}`}
                            aria-label={`Call ${lead.student_name}`}
                            title="Call"
                            className="grid size-8 place-items-center rounded-lg border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                          >
                            <Phone aria-hidden="true" className="size-4" />
                          </a>
                        ) : (
                          <span
                            title="No phone number"
                            className="grid size-8 cursor-not-allowed place-items-center rounded-lg border border-slate-800 bg-slate-900 text-slate-600"
                          >
                            <Phone aria-hidden="true" className="size-4" />
                          </span>
                        )}

                        {/* Flag / un-flag */}
                        {flagsUnavailable ? null : manualFlags.length ? (
                          <form action={clearLeadFlagAction}>
                            <input type="hidden" name="flag_id" value={manualFlags[0].id} />
                            <button
                              type="submit"
                              title="Clear manual flag"
                              aria-label="Clear manual flag"
                              className="grid size-8 place-items-center rounded-lg border border-red-500/50 bg-red-500/15 text-red-400 hover:bg-red-500/25"
                            >
                              <Flag aria-hidden="true" className="size-4 fill-current" />
                            </button>
                          </form>
                        ) : (
                          <details className="relative">
                            <summary
                              title="Add manual flag"
                              aria-label="Add manual flag"
                              className="grid size-8 cursor-pointer list-none place-items-center rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-400 hover:bg-amber-500/20 [&::-webkit-details-marker]:hidden"
                            >
                              <Flag aria-hidden="true" className="size-4 fill-current" />
                            </summary>
                            <form
                              action={createLeadFlagAction}
                              className="absolute right-0 top-9 z-20 w-64 space-y-2 rounded-lg border border-slate-700 bg-slate-950 p-3 shadow-xl"
                            >
                              <input type="hidden" name="lead_id" value={lead.id} />
                              <input
                                name="reason"
                                required
                                maxLength={2000}
                                placeholder="Why flag this lead?"
                                className={`${inputClass} w-full`}
                              />
                              <button type="submit" className="w-full rounded-lg bg-red-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-400">
                                Add flag
                              </button>
                            </form>
                          </details>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="border-t border-slate-800 px-5 py-3 text-[11px] text-slate-500">
            Showing {rows.length} flagged lead(s) from the latest 200 records.
          </p>
        </section>
      )}
    </div>
  );
}