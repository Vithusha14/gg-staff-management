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

function fullName(person: ProfileName) {
  return [person.first_name, person.last_name]
    .filter((name): name is string => Boolean(name?.trim()))
    .join(" ") || "Team member";
}

export async function EmployeeFollowupsCenter({
  role,
}: {
  role: "admin" | "hr_manager";
}) {
  const supabase = await createClient();
  const [followupResult, profileResult] = await Promise.all([
    supabase
      .from("employee_followups")
      .select("id, employee_id, author_id, category, discussion_notes, action_items, status, followup_at, reminder_at")
      .order("followup_at", { ascending: false })
      .limit(100),
    supabase
      .from("profiles")
      .select("id, first_name, last_name, employment_status")
      .eq("role", "staff")
      .eq("employment_status", "active")
      .order("first_name"),
  ]);
  const records = (followupResult.data ?? []) as EmployeeFollowup[];
  const employees = ((profileResult.data ?? []) as ProfileName[]).map((person) => ({
    id: person.id,
    name: fullName(person),
  }));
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
        title={role === "admin" ? "Staff Performance" : "Performance Follow-Ups"}
        description="Record and review operational follow-ups. This module does not assign a performance score or infer overdue status."
      />
      {loadError ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          Follow-up records could not be loaded.
        </p>
      ) : (
        <>
          <EmployeeFollowupForm employees={employees} />
          {records.length === 0 ? (
            <EmptyState title="No follow-ups recorded" description="Staff follow-up notes will appear here." />
          ) : (
            <div className="space-y-4">
              {records.map((record) => (
                <article key={record.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-bold capitalize text-slate-900">{record.category.replace(/_/g, " ")}</h3>
                        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold capitalize text-slate-700">{record.status.replace(/_/g, " ")}</span>
                      </div>
                      <p className="mt-1 text-sm text-slate-500">
                        {names.get(record.employee_id) ?? "Team member"}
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
