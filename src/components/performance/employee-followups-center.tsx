import Link from "next/link";
import { EmptyState } from "@/components/dashboard/empty-state";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { EmployeeFollowupForm, EmployeeFollowupStatusForm } from "@/components/performance/employee-followup-forms";
import { createClient } from "@/lib/supabase/server";

type EmployeeFollowup = {
  id: string;
  employee_id: string;
  author_id: string;
  category: string;
  discussion_notes: string;
  action_items: string | null;
  status: string;
  followup_at: string;
  reminder_at: string | null;
};

type ProfileName = {
  id: string;
  first_name: string | null;
  last_name: string | null;
  employment_status: string;
};

type Params = Record<string, string | string[] | undefined>;
const pick = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

const STATUSES = [
  { value: "open", label: "Open", tone: "border-t-sky-500" },
  { value: "in_progress", label: "In progress", tone: "border-t-amber-500" },
  { value: "completed", label: "Completed", tone: "border-t-emerald-500" },
  { value: "cancelled", label: "Cancelled", tone: "border-t-slate-400" },
] as const;
const CATEGORIES = ["performance", "attendance", "conduct", "support", "other"] as const;
const STATUS_BADGE: Record<string, string> = {
  open: "bg-sky-50 text-sky-700",
  in_progress: "bg-amber-50 text-amber-700",
  completed: "bg-emerald-50 text-emerald-700",
  cancelled: "bg-slate-100 text-slate-600",
};
const filterField =
  "mt-1 block rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500";

function fullName(person: ProfileName) {
  return [person.first_name, person.last_name]
    .filter((name): name is string => Boolean(name?.trim()))
    .join(" ") || "Team member";
}

export async function EmployeeFollowupsCenter({
  role,
  searchParams = {},
}: {
  role: "admin" | "hr_manager";
  searchParams?: Params;
}) {
  const supabase = await createClient();
  const rawStatus = pick(searchParams.status);
  const rawCategory = pick(searchParams.category);
  const rawStaff = pick(searchParams.staff);
  const statusFilter = STATUSES.some((s) => s.value === rawStatus) ? rawStatus : undefined;
  const categoryFilter = (CATEGORIES as readonly string[]).includes(rawCategory ?? "") ? rawCategory : undefined;
  const staffFilter = rawStaff && /^[0-9a-f-]{36}$/i.test(rawStaff) ? rawStaff : undefined;
  const filtered = Boolean(statusFilter || categoryFilter || staffFilter);

  let followupQuery = supabase
    .from("employee_followups")
    .select("id, employee_id, author_id, category, discussion_notes, action_items, status, followup_at, reminder_at")
    .order("followup_at", { ascending: false })
    .limit(100);
  if (statusFilter) followupQuery = followupQuery.eq("status", statusFilter);
  if (categoryFilter) followupQuery = followupQuery.eq("category", categoryFilter);
  if (staffFilter) followupQuery = followupQuery.eq("employee_id", staffFilter);

  const [followupResult, profileResult, totalsResult] = await Promise.all([
    followupQuery,
    supabase
      .from("profiles")
      .select("id, first_name, last_name, employment_status")
      .eq("role", "staff")
      .eq("employment_status", "active")
      .order("first_name"),
    supabase.from("employee_followups").select("status").limit(5000),
  ]);
  const records = (followupResult.data ?? []) as EmployeeFollowup[];
  const employees = ((profileResult.data ?? []) as ProfileName[]).map((person) => ({
    id: person.id,
    name: fullName(person),
  }));
  const totals = new Map<string, number>();
  for (const row of (totalsResult.data ?? []) as { status: string }[]) {
    totals.set(row.status, (totals.get(row.status) ?? 0) + 1);
  }
  let names = new Map<string, string>();
  let loadError = Boolean(followupResult.error || profileResult.error);

  if (!loadError && records.length > 0) {
    const actorIds = [...new Set(records.map((record) => record.author_id))];
    const { data: authors, error: authorError } = await supabase
      .from("profiles")
      .select("id, first_name, last_name, employment_status")
      .in("id", actorIds);
    if (authorError) {
      loadError = true;
    } else {
      names = new Map(
        ((authors ?? []) as ProfileName[]).map((person) => [person.id, fullName(person)]),
      );
      for (const employee of employees) names.set(employee.id, employee.name);
    }
  }

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Employee follow-ups"
        title={role === "admin" ? "Staff Follow-up" : "Performance Follow-Ups"}
        description="Record, track and close follow-ups with staff. Each new follow-up or status change notifies the staff member. This module does not assign a performance score or infer overdue status."
      />
      {loadError ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          Follow-up records could not be loaded.
        </p>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {STATUSES.map((s) => (
              <Link
                key={s.value}
                href={`?status=${s.value}`}
                className={`rounded-2xl border border-t-2 border-slate-200 bg-white px-5 py-4 shadow-sm transition-colors hover:bg-slate-50 ${s.tone}`}
              >
                <p className="text-3xl font-bold tabular-nums text-slate-900">{totals.get(s.value) ?? 0}</p>
                <p className="mt-1 text-sm font-medium text-slate-700">{s.label}</p>
              </Link>
            ))}
          </div>

          <EmployeeFollowupForm employees={employees} />

          <form method="get" className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <label className="text-xs font-medium text-slate-600">
              Staff member
              <select name="staff" defaultValue={staffFilter ?? ""} className={filterField}>
                <option value="">All staff</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>{e.name}</option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-slate-600">
              Status
              <select name="status" defaultValue={statusFilter ?? ""} className={filterField}>
                <option value="">All statuses</option>
                {STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-slate-600">
              Category
              <select name="category" defaultValue={categoryFilter ?? ""} className={`${filterField} capitalize`}>
                <option value="">All categories</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
            <button type="submit" className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-bold text-white hover:bg-sky-800">
              Apply
            </button>
            {filtered ? (
              <Link href="?" className="px-2 py-2 text-sm font-semibold text-sky-700 hover:underline">
                Clear filters
              </Link>
            ) : null}
          </form>

          {records.length === 0 ? (
            <EmptyState
              title={filtered ? "No follow-ups match these filters" : "No follow-ups recorded"}
              description={filtered ? "Try clearing a filter." : "Staff follow-up notes will appear here."}
            />
          ) : (
            <div className="space-y-4">
              {records.map((record) => (
                <article key={record.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-bold capitalize text-slate-900">{record.category.replace(/_/g, " ")}</h3>
                        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${STATUS_BADGE[record.status] ?? "bg-slate-100 text-slate-700"}`}>
                          {record.status.replace(/_/g, " ")}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-slate-500">
                        <Link href={`${role === "admin" ? "/admin/staff" : "/hr/staff"}/${record.employee_id}`} className="font-medium text-sky-700 hover:underline">
                          {names.get(record.employee_id) ?? "Team member"}
                        </Link>
                        {" · "}Recorded {new Date(record.followup_at).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })}
                        {record.reminder_at ? ` · Reminder ${new Date(record.reminder_at).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })}` : ""}
                      </p>
                    </div>
                  </div>
                  <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-700">{record.discussion_notes}</p>
                  {record.action_items ? <p className="mt-3 whitespace-pre-wrap text-sm text-slate-600"><span className="font-semibold">Action items: </span>{record.action_items}</p> : null}
                  <p className="mt-3 text-xs text-slate-400">Recorded by {names.get(record.author_id) ?? "Team member"}</p>
                  <EmployeeFollowupStatusForm id={record.id} status={record.status} />
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
