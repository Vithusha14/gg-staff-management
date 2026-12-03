import { EmptyState } from "@/components/dashboard/empty-state";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { createClient } from "@/lib/supabase/server";

type AuditEntry = {
  id: string;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  metadata: { changed_fields?: unknown } | null;
  created_at: string;
};

type ProfileName = {
  id: string;
  first_name: string | null;
  last_name: string | null;
};

const staffEntityTypes = [
  "profiles",
  "tasks",
  "attendance",
  "leave_requests",
  "petty_cash",
  "employee_followups",
  "daily_work_reports",
];

export async function StaffActivityCenter() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("audit_logs")
    .select("id, actor_id, action, entity_type, entity_id, metadata, created_at")
    .in("entity_type", staffEntityTypes)
    .order("created_at", { ascending: false })
    .limit(100);
  const entries = (data ?? []) as AuditEntry[];
  let actorNames = new Map<string, string>();
  let loadError = Boolean(error);

  if (!error && entries.length > 0) {
    const actorIds = [...new Set(entries.flatMap((entry) => (entry.actor_id ? [entry.actor_id] : [])))];
    if (actorIds.length > 0) {
      const { data: profiles, error: profilesError } = await supabase
        .from("profiles")
        .select("id, first_name, last_name")
        .in("id", actorIds);
      if (profilesError) {
        loadError = true;
      } else {
        actorNames = new Map(
          ((profiles ?? []) as ProfileName[]).map((profile) => [
            profile.id,
            [profile.first_name, profile.last_name]
              .filter((name): name is string => Boolean(name?.trim()))
              .join(" ") || "Team member",
          ]),
        );
      }
    }
  }

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Database audit trail"
        title="Staff Activity"
        description="Recent recorded changes to staff, tasks, attendance, leave, petty cash, employee follow-ups, and work reports. Activity is not inferred."
      />
      {loadError ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          The activity log could not be loaded.
        </p>
      ) : entries.length === 0 ? (
        <EmptyState
          title="No activity recorded"
          description="Database-audited staff changes will appear here."
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3">When</th>
                <th className="px-5 py-3">Actor</th>
                <th className="px-5 py-3">Action</th>
                <th className="px-5 py-3">Record</th>
                <th className="px-5 py-3">Changed fields</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {entries.map((entry) => {
                const changedFields = entry.metadata?.changed_fields;
                const fields =
                  Array.isArray(changedFields) &&
                  changedFields.every((field): field is string => typeof field === "string")
                    ? changedFields.join(", ")
                    : "—";
                return (
                  <tr key={entry.id}>
                    <td className="px-5 py-4 text-slate-600">
                      {new Date(entry.created_at).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })}
                    </td>
                    <td className="px-5 py-4 font-medium text-slate-800">
                      {entry.actor_id ? actorNames.get(entry.actor_id) ?? "Team member" : "System"}
                    </td>
                    <td className="px-5 py-4 capitalize text-slate-600">{entry.action}</td>
                    <td className="px-5 py-4 text-slate-600">
                      <span className="capitalize">{entry.entity_type.replace(/_/g, " ")}</span>
                      <span className="block max-w-48 truncate font-mono text-[10px] text-slate-400">{entry.entity_id}</span>
                    </td>
                    <td className="max-w-64 px-5 py-4 text-slate-600">{fields}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
