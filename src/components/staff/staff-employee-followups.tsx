import { EmptyState } from "@/components/dashboard/empty-state";
import { createClient } from "@/lib/supabase/server";

type EmployeeFollowup = {
  id: string;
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
};

function fullName(person: ProfileName) {
  return (
    [person.first_name, person.last_name]
      .filter((name): name is string => Boolean(name?.trim()))
      .join(" ") || "HR / Admin"
  );
}

export async function StaffEmployeeFollowups({ employeeId }: { employeeId: string }) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("employee_followups")
    .select(
      "id, author_id, category, discussion_notes, action_items, status, followup_at, reminder_at",
    )
    .eq("employee_id", employeeId)
    .order("followup_at", { ascending: false })
    .limit(100);

  if (error) {
    console.error("Staff employee follow-ups load failed.", error.code ?? "unknown");
    return (
      <p
        role="alert"
        className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-900"
      >
        HR/Admin follow-ups could not be loaded. Ask Admin to apply the latest database migration if
        this continues.
      </p>
    );
  }

  const records = (data ?? []) as EmployeeFollowup[];
  if (records.length === 0) {
    return (
      <EmptyState
        title="No HR/Admin follow-ups yet"
        description="When HR or Admin records a performance or attendance follow-up for you, it appears here - separate from lead follow-ups."
      />
    );
  }

  const authorIds = [...new Set(records.map((record) => record.author_id))];
  const { data: authors } = await supabase
    .from("profiles")
    .select("id, first_name, last_name")
    .in("id", authorIds);
  const names = new Map(
    ((authors ?? []) as ProfileName[]).map((person) => [person.id, fullName(person)]),
  );

  return (
    <div className="space-y-4">
      <p className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-4 py-3 text-sm font-medium leading-6 text-[var(--text-primary)]">
        These are follow-ups created by HR or Admin about your work. Lead call history stays under
        Lead follow-ups.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {records.map((record) => (
          <article
            key={record.id}
            className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm"
          >
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold capitalize text-[var(--text-primary)]">
                {record.category.replace(/_/g, " ")}
              </h3>
              <span className="rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] px-2.5 py-0.5 text-[11px] font-semibold capitalize text-[var(--text-primary)]">
                {record.status.replace(/_/g, " ")}
              </span>
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Recorded{" "}
              {new Date(record.followup_at).toLocaleString("en-LK", {
                timeZone: "Asia/Colombo",
              })}
            </p>
            {record.reminder_at ? (
              <p className="mt-1 text-xs font-semibold text-amber-700">
                Schedule / reminder:{" "}
                {new Date(record.reminder_at).toLocaleString("en-LK", {
                  timeZone: "Asia/Colombo",
                })}
              </p>
            ) : null}
            <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[var(--text-primary)]">
              {record.discussion_notes}
            </p>
            {record.action_items ? (
              <p className="mt-2 whitespace-pre-wrap text-sm text-[var(--text-secondary)]">
                <span className="font-semibold text-[var(--text-primary)]">Action items: </span>
                {record.action_items}
              </p>
            ) : null}
            <p className="mt-3 text-xs text-[var(--text-muted)]">
              Recorded by {names.get(record.author_id) ?? "HR / Admin"}
            </p>
          </article>
        ))}
      </div>
    </div>
  );
}
