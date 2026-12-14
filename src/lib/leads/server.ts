
import "server-only";

import { createClient } from "@/lib/supabase/server";
import {
  leadFollowupSchema,
  leadSchema,
  leadActivitySchema,
  staffAssigneeSchema,
  type Lead,
  type LeadApplication,
  type LeadActivity,
  type LeadCardFollowup,
  type LeadFollowup,
  type StaffAssignee,
} from "./types";

const LEAD_SELECT =
  "id, student_name, student_email, student_phone, course_interest, source, status, notes, created_by, assigned_to, created_at, updated_at";

const FOLLOWUP_SELECT =
  "id, lead_id, author_id, interaction_type, notes, outcome, next_followup_at, created_at";

export type LeadListResult =
  | { ok: true; leads: Lead[]; count: number }
  | { ok: false };

export type LeadFilters = {
  search: string;
  status: string;
  source: string;
  sourceGroup?: "organic" | "inorganic" | "";
  assignedTo: string;
  course?: string;
  dateFrom?: string;
  dateTo?: string;
  flaggedOnly?: boolean;
  sort: "newest" | "oldest" | "name";
  page: number;
  pageSize: number;
};

export type FollowupFeedItem = LeadFollowup & {
  lead: Pick<Lead, "id" | "student_name">;
};

function safeSearchValue(value: string) {
  return value
    .trim()
    .slice(0, 100)
    .replace(/[^\p{L}\p{N}\s@+._-]/gu, " ");
}

function isValidDateFilter(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const date = new Date(`${value}T00:00:00.000Z`);

  return (
    Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

export async function isLeadWorkflowReady(): Promise<boolean> {
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("lead_workflow_ready");

  if (error) {
    console.error(
      "Lead workflow readiness check failed.",
      error.code ?? "unknown",
    );

    return false;
  }

  return data === true;
}

export type PendingLeadRemovalRequest = {
  id: string;
  lead_id: string;
  requested_by: string;
  reason: string | null;
  created_at: string;
  student_name: string;
  student_email: string | null;
  student_phone: string | null;
  requester_name: string;
};

export type PendingLeadRemovalResult = {
  requests: PendingLeadRemovalRequest[];
  error: string | null;
};

function mapPendingRows(
  rows: Array<Record<string, unknown>>,
): PendingLeadRemovalRequest[] {
  return rows.map((row) => ({
    id: String(row.id),
    lead_id: String(row.lead_id),
    requested_by: String(row.requested_by),
    reason: row.reason == null ? null : String(row.reason),
    created_at: String(row.created_at),
    student_name: String(row.student_name ?? "Lead"),
    student_email:
      row.student_email == null ? null : String(row.student_email),
    student_phone:
      row.student_phone == null ? null : String(row.student_phone),
    requester_name: String(row.requester_name ?? "Staff member"),
  }));
}

async function hydratePendingRows(
  client: {
    from: Awaited<ReturnType<typeof createClient>>["from"];
  },
  pending: Array<{
    id: string;
    lead_id: string;
    requested_by: string;
    reason: string | null;
    created_at: string;
  }>,
): Promise<PendingLeadRemovalRequest[]> {
  if (!pending.length) return [];

  const leadIds = [...new Set(pending.map((r) => r.lead_id))];
  const requesterIds = [...new Set(pending.map((r) => r.requested_by))];

  const [leadsRes, profilesRes] = await Promise.all([
    client
      .from("leads")
      .select("id, student_name, student_email, student_phone")
      .in("id", leadIds),
    client
      .from("profiles")
      .select("id, first_name, last_name")
      .in("id", requesterIds),
  ]);

  const leadById = new Map(
    (leadsRes.data ?? []).map((l) => [l.id, l as Record<string, unknown>]),
  );
  const nameById = new Map(
    (profilesRes.data ?? []).map((p) => [
      p.id,
      [p.first_name, p.last_name].filter(Boolean).join(" ").trim() ||
        "Staff member",
    ]),
  );

  return pending.map((row) => {
    const lead = leadById.get(row.lead_id);
    return {
      id: String(row.id),
      lead_id: String(row.lead_id),
      requested_by: String(row.requested_by),
      reason: row.reason == null ? null : String(row.reason),
      created_at: String(row.created_at),
      student_name: lead
        ? String(lead.student_name ?? "Lead")
        : "Lead (details unavailable)",
      student_email:
        lead?.student_email == null ? null : String(lead.student_email),
      student_phone:
        lead?.student_phone == null ? null : String(lead.student_phone),
      requester_name: nameById.get(row.requested_by) ?? "Staff member",
    };
  });
}

export async function getPendingLeadRemovalRequests(): Promise<PendingLeadRemovalResult> {
  const supabase = await createClient();
  const migrationHint =
    "Database permissions block this page. Open Supabase → SQL Editor, run migration file 20261214130000_hr_lead_removal_reviewers.sql, then refresh.";

  // 1) Preferred: security-definer RPC (HR can list even with older admin-only RLS)
  const rpc = await supabase.rpc("list_pending_lead_removal_requests");
  if (!rpc.error && Array.isArray(rpc.data)) {
    return {
      requests: mapPendingRows(rpc.data as Array<Record<string, unknown>>),
      error: null,
    };
  }

  // 2) Direct table read as signed-in reviewer
  const direct = await supabase
    .from("lead_removal_requests")
    .select("id, lead_id, requested_by, reason, created_at")
    .eq("status", "pending")
    .order("created_at", { ascending: true })
    .limit(50);

  if (!direct.error && (direct.data?.length ?? 0) > 0) {
    return {
      requests: await hydratePendingRows(supabase, direct.data ?? []),
      error: null,
    };
  }

  // 3) Service role fallback (needs GRANT ALL TO service_role / secret key grants)
  let adminPermissionDenied = false;
  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const admin = createAdminClient();
    if (admin) {
      const adminRows = await admin
        .from("lead_removal_requests")
        .select("id, lead_id, requested_by, reason, created_at")
        .eq("status", "pending")
        .order("created_at", { ascending: true })
        .limit(50);

      if (!adminRows.error) {
        return {
          requests: await hydratePendingRows(admin, adminRows.data ?? []),
          error: null,
        };
      }

      adminPermissionDenied = /permission denied|42501/i.test(
        adminRows.error.message ?? "",
      );
      console.error("Admin pending removal load failed.", adminRows.error.message);
    }
  } catch (adminError) {
    console.error("Admin pending removal load crashed.", adminError);
  }

  // Empty user select can mean true empty OR silent RLS hide.
  // If RPC is missing / admin grant missing, surface the migration action.
  const rpcMissing = /function|schema cache|does not exist/i.test(
    rpc.error?.message ?? "",
  );
  if (adminPermissionDenied || rpcMissing) {
    // Confirm notifications exist so we don't scare on a truly empty table.
    const notif = await supabase
      .from("notifications")
      .select("id")
      .eq("notification_type", "lead_removal_request")
      .limit(1);
    if (!notif.error && (notif.data?.length ?? 0) > 0) {
      return { requests: [], error: migrationHint };
    }
    if (adminPermissionDenied || rpcMissing) {
      return { requests: [], error: migrationHint };
    }
  }

  if (direct.error) {
    console.error("Pending lead removal requests failed.", direct.error.message);
    return {
      requests: [],
      error: /permission denied|42501|row-level security|policy/i.test(
        direct.error.message,
      )
        ? migrationHint
        : direct.error.message,
    };
  }

  return { requests: [], error: null };
}

export async function getLeads(
  filters: LeadFilters,
  role: "admin" | "hr_manager" | "staff" | "student",
  userId: string,
): Promise<LeadListResult> {
  if (!(await isLeadWorkflowReady())) {
    return { ok: false };
  }

  const supabase = await createClient();

  let query = supabase
    .from("leads")
    .select(LEAD_SELECT, { count: "exact" });

  if (role === "staff") {
    query = query.eq("assigned_to", userId);
  } else if (filters.assignedTo === "unassigned") {
    query = query.is("assigned_to", null);
  } else if (filters.assignedTo) {
    query = query.eq("assigned_to", filters.assignedTo);
  }

  if (filters.source) {
    query = query.eq("source", filters.source);
  }

  if (filters.sourceGroup) {
    query = query.ilike("source", filters.sourceGroup);
  }

  const course = safeSearchValue(filters.course ?? "");

  if (course) {
    query = query.ilike("course_interest", `%${course}%`);
  }

  if (filters.dateFrom && isValidDateFilter(filters.dateFrom)) {
    query = query.gte(
      "created_at",
      `${filters.dateFrom}T00:00:00+05:30`,
    );
  }

  if (filters.dateTo && isValidDateFilter(filters.dateTo)) {
    const nextDay = new Date(`${filters.dateTo}T00:00:00.000Z`);

    nextDay.setUTCDate(nextDay.getUTCDate() + 1);

    query = query.lt(
      "created_at",
      `${nextDay.toISOString().slice(0, 10)}T00:00:00+05:30`,
    );
  }

  if (
    filters.status === "new" ||
    filters.status === "contacted" ||
    filters.status === "qualified" ||
    filters.status === "unqualified" ||
    filters.status === "converted"
  ) {
    query = query.eq("status", filters.status);
  } else if (filters.status === "active") {
    query = query.in("status", ["contacted", "qualified"]);
  }

  if (filters.flaggedOnly) {
    query = query.or(
      "assigned_to.is.null,and(student_email.is.null,student_phone.is.null)",
    );
  }

  const search = safeSearchValue(filters.search);

  if (search) {
    const pattern = `*${search}*`;

    const uuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        search,
      );

    query = query.or(
      [
        `student_name.ilike.${pattern}`,
        `student_email.ilike.${pattern}`,
        `student_phone.ilike.${pattern}`,
        `course_interest.ilike.${pattern}`,
        ...(uuid ? [`id.eq.${search}`] : []),
      ].join(","),
    );
  }

  const from = (filters.page - 1) * filters.pageSize;

  const { data, error, count } = await query
    .order(
      filters.sort === "name" ? "student_name" : "created_at",
      {
        ascending:
          filters.sort === "oldest" || filters.sort === "name",
      },
    )
    .order("id", { ascending: true })
    .range(from, from + filters.pageSize - 1);

  if (error) {
    console.error(
      "Lead list query failed.",
      error.code ?? "unknown",
      error.message,
    );

    return { ok: false };
  }

  const parsed = leadSchema.array().safeParse(data ?? []);

  if (!parsed.success) {
    console.error(
      "Lead list contains invalid data.",
      parsed.error.flatten(),
    );

    return { ok: false };
  }

  return {
    ok: true,
    leads: parsed.data,
    count: count ?? 0,
  };
}

export async function getLeadSources(): Promise<
  { ok: true; sources: string[] } | { ok: false; sources: [] }
> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("leads")
    .select("source")
    .not("source", "is", null)
    .order("source")
    .limit(500);

  if (error) {
    console.error(
      "Lead sources query failed.",
      error.code ?? "unknown",
    );

    return { ok: false, sources: [] };
  }

  return {
    ok: true,
    sources: [
      ...new Set(
        (data ?? [])
          .map((row) => row.source)
          .filter(
            (value): value is string =>
              Boolean(value?.trim()),
          ),
      ),
    ].slice(0, 100),
  };
}

export async function getLeadFilterCounts(
  sources: string[],
): Promise<
  | {
      ok: true;
      total: number;
      statuses: Record<string, number>;
      sources: Record<string, number>;
      sourceGroups: Record<string, number>;
    }
  | { ok: false }
> {
  const supabase = await createClient();

  const [
    total,
    statusResults,
    sourceResults,
    organic,
    inorganic,
  ] = await Promise.all([
    supabase
      .from("leads")
      .select("id", { count: "exact", head: true }),

    Promise.all(
      [
        "new",
        "active",
        "contacted",
        "qualified",
        "unqualified",
        "converted",
      ].map((status) => {
        let query = supabase
          .from("leads")
          .select("id", { count: "exact", head: true });

        if (status === "active") {
          query = query.in("status", [
            "contacted",
            "qualified",
          ]);
        } else {
          query = query.eq("status", status);
        }

        return query;
      }),
    ),

    Promise.all(
      sources.map((source) =>
        supabase
          .from("leads")
          .select("id", { count: "exact", head: true })
          .eq("source", source),
      ),
    ),

    supabase
      .from("leads")
      .select("id", { count: "exact", head: true })
      .ilike("source", "organic"),

    supabase
      .from("leads")
      .select("id", { count: "exact", head: true })
      .ilike("source", "inorganic"),
  ]);

  if (
    [
      total,
      ...statusResults,
      ...sourceResults,
      organic,
      inorganic,
    ].some((result) => result.error)
  ) {
    console.error("Lead filter counts query failed.");

    return { ok: false };
  }

  return {
    ok: true,
    total: total.count ?? 0,

    statuses: Object.fromEntries(
      statusResults.map((result, index) => [
        [
          "new",
          "active",
          "contacted",
          "qualified",
          "unqualified",
          "converted",
        ][index],
        result.count ?? 0,
      ]),
    ),

    sources: Object.fromEntries(
      sourceResults.map((result, index) => [
        sources[index],
        result.count ?? 0,
      ]),
    ),

    sourceGroups: {
      organic: organic.count ?? 0,
      inorganic: inorganic.count ?? 0,
    },
  };
}

export async function getLeadCardData(
  leadIds: string[],
): Promise<
  | {
      ok: true;
      applications: LeadApplication[];
      followups: LeadCardFollowup[];
    }
  | { ok: false }
> {
  if (leadIds.length === 0) {
    return {
      ok: true,
      applications: [],
      followups: [],
    };
  }

  const supabase = await createClient();

  const [applications, followups] = await Promise.all([
    supabase
      .from("admissions")
      .select(
        "id, lead_id, application_number, program, status",
      )
      .in("lead_id", leadIds)
      .order("created_at", { ascending: false }),

    supabase
      .from("lead_followups")
      .select(
        "lead_id, next_followup_at, created_at",
      )
      .in("lead_id", leadIds)
      .order("created_at", { ascending: false })
      .limit(Math.max(1000, leadIds.length * 20)),
  ]);

  if (applications.error || followups.error) {
    console.error(
      "Lead card details query failed.",
      applications.error?.code ??
        followups.error?.code ??
        "unknown",
    );

    return { ok: false };
  }

  return {
    ok: true,
    applications: applications.data ?? [],
    followups: followups.data ?? [],
  };
}

export async function getLead(
  id: string,
): Promise<Lead | null> {
  if (!(await isLeadWorkflowReady())) {
    return null;
  }

  const supabase = await createClient();

  const { data, error } = await supabase
    .from("leads")
    .select(LEAD_SELECT)
    .eq("id", id)
    .maybeSingle();

  if (error) {
    console.error(
      "Lead query failed.",
      error.code ?? "unknown",
      error.message,
    );

    return null;
  }

  const parsed = leadSchema.safeParse(data);

  return parsed.success ? parsed.data : null;
}

export async function getLeadFollowups(
  leadId: string,
): Promise<
  { ok: true; followups: LeadFollowup[] } | { ok: false }
> {
  if (!(await isLeadWorkflowReady())) {
    return { ok: false };
  }

  const supabase = await createClient();

  const { data, error } = await supabase
    .from("lead_followups")
    .select(FOLLOWUP_SELECT)
    .eq("lead_id", leadId)
    .order("created_at", { ascending: false });

  if (error) {
    console.error(
      "Lead follow-up query failed.",
      error.code ?? "unknown",
      error.message,
    );

    return { ok: false };
  }

  const parsed = leadFollowupSchema.array().safeParse(data ?? []);

  if (!parsed.success) {
    console.error(
      "Lead follow-up list contains invalid data.",
      parsed.error.flatten(),
    );

    return { ok: false };
  }

  return {
    ok: true,
    followups: parsed.data,
  };
}

export async function getFollowupFeed(
  page: number,
  pageSize: number,
): Promise<
  | {
      ok: true;
      items: FollowupFeedItem[];
      count: number;
    }
  | { ok: false }
> {
  if (!(await isLeadWorkflowReady())) {
    return { ok: false };
  }

  const supabase = await createClient();

  const from = (page - 1) * pageSize;

  const { data, error, count } = await supabase
    .from("lead_followups")
    .select(FOLLOWUP_SELECT, { count: "exact" })
    .order("created_at", { ascending: false })
    .range(from, from + pageSize - 1);

  if (error) {
    console.error(
      "Follow-up feed query failed.",
      error.code ?? "unknown",
      error.message,
    );

    return { ok: false };
  }

  const parsedFollowups =
    leadFollowupSchema.array().safeParse(data ?? []);

  if (!parsedFollowups.success) {
    console.error(
      "Follow-up feed contains invalid data.",
      parsedFollowups.error.flatten(),
    );

    return { ok: false };
  }

  if (parsedFollowups.data.length === 0) {
    return {
      ok: true,
      items: [],
      count: count ?? 0,
    };
  }

  const leadIds = [
    ...new Set(
      parsedFollowups.data.map(
        (followup) => followup.lead_id,
      ),
    ),
  ];

  const { data: leads, error: leadsError } = await supabase
    .from("leads")
    .select("id, student_name")
    .in("id", leadIds);

  if (leadsError) {
    console.error(
      "Follow-up lead names query failed.",
      leadsError.code ?? "unknown",
      leadsError.message,
    );

    return { ok: false };
  }

  const namesById = new Map(
    (leads ?? []).map((lead) => [
      lead.id,
      lead.student_name,
    ]),
  );

  if (namesById.size !== leadIds.length) {
    console.error(
      "Follow-up feed references leads unavailable to the current role.",
    );

    return { ok: false };
  }

  const items = parsedFollowups.data.flatMap((followup) => {
    const studentName = namesById.get(followup.lead_id);

    return studentName
      ? [
          {
            ...followup,
            lead: {
              id: followup.lead_id,
              student_name: studentName,
            },
          },
        ]
      : [];
  });

  return {
    ok: true,
    items,
    count: count ?? 0,
  };
}

export async function getStaffAssignees(): Promise<
  { ok: true; staff: StaffAssignee[] } | { ok: false }
> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("profiles")
    .select(
      "id, first_name, last_name, work_email, employment_status",
    )
    .eq("role", "staff")
    .eq("employment_status", "active")
    .order("first_name");

  if (error) {
    console.error(
      "Lead assignee query failed.",
      error.code ?? "unknown",
      error.message,
    );

    return { ok: false };
  }

  const parsed = staffAssigneeSchema.array().safeParse(data ?? []);

  if (!parsed.success) {
    console.error(
      "Lead assignee query contains invalid data.",
      parsed.error.flatten(),
    );

    return { ok: false };
  }

  return {
    ok: true,
    staff: parsed.data,
  };
}

export async function getStaffAssignee(
  id: string | null,
): Promise<StaffAssignee | null> {
  if (!id) {
    return null;
  }

  const supabase = await createClient();

  const { data, error } = await supabase
    .from("profiles")
    .select(
      "id, first_name, last_name, work_email, employment_status",
    )
    .eq("id", id)
    .eq("role", "staff")
    .maybeSingle();

  if (error) {
    console.error(
      "Lead assignee profile query failed.",
      error.code ?? "unknown",
      error.message,
    );

    return null;
  }

  const parsed = staffAssigneeSchema.safeParse(data);

  return parsed.success ? parsed.data : null;
}

export async function getLeadActivity(
  leadId: string,
): Promise<
  { ok: true; activities: LeadActivity[] } | { ok: false }
> {
  if (!(await isLeadWorkflowReady())) {
    return { ok: false };
  }

  const supabase = await createClient();

  const {
    data: followups,
    error: followupsError,
  } = await supabase
    .from("lead_followups")
    .select("id")
    .eq("lead_id", leadId);

  if (followupsError) {
    console.error(
      "Lead activity follow-up lookup failed.",
      followupsError.code ?? "unknown",
      followupsError.message,
    );

    return { ok: false };
  }

  const followupIds = (followups ?? []).map(
    (followup) => followup.id,
  );

  const [leadEvents, followupEvents] = await Promise.all([
    supabase
      .from("audit_logs")
      .select(
        "id, actor_id, action, entity_type, metadata, created_at",
      )
      .eq("entity_type", "leads")
      .eq("entity_id", leadId)
      .order("created_at", { ascending: false }),

    followupIds.length
      ? supabase
          .from("audit_logs")
          .select(
            "id, actor_id, action, entity_type, metadata, created_at",
          )
          .eq("entity_type", "lead_followups")
          .in("entity_id", followupIds)
          .order("created_at", { ascending: false })
      : Promise.resolve({
          data: [],
          error: null,
        }),
  ]);

  if (leadEvents.error || followupEvents.error) {
    console.error(
      "Lead activity timeline query failed.",
      leadEvents.error?.code ??
        followupEvents.error?.code ??
        "unknown",
    );

    return { ok: false };
  }

  const events = [
    ...(leadEvents.data ?? []),
    ...(followupEvents.data ?? []),
  ].sort((left, right) =>
    right.created_at.localeCompare(left.created_at),
  );

  const actorIds = [
    ...new Set(
      events.flatMap((event) =>
        event.actor_id ? [event.actor_id] : [],
      ),
    ),
  ];

  const { data: actors, error: actorsError } = actorIds.length
    ? await supabase
        .from("profiles")
        .select("id, first_name, last_name")
        .in("id", actorIds)
    : {
        data: [],
        error: null,
      };

  if (actorsError) {
    console.error(
      "Lead activity actor lookup failed.",
      actorsError.code ?? "unknown",
      actorsError.message,
    );

    return { ok: false };
  }

  const actorNames = new Map(
    (actors ?? []).map(
      (actor): [string, string] => [
        actor.id,
        [actor.first_name, actor.last_name]
          .filter(Boolean)
          .join(" "),
      ],
    ),
  );

  const parsed = leadActivitySchema.array().safeParse(
    events.map((event) => ({
      ...event,
      actor_name: event.actor_id
        ? actorNames.get(event.actor_id) || "Team member"
        : "Unknown actor",
    })),
  );

  if (!parsed.success) {
    console.error(
      "Lead activity timeline contains invalid data.",
      parsed.error.flatten(),
    );

    return { ok: false };
  }

  return {
    ok: true,
    activities: parsed.data,
  };
}
