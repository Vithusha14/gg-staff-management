import Link from "next/link";
import {
  ArrowRightLeft,
  Bot,
  CircleAlert,
  Clock3,
  Play,
  RotateCcw,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import {
  deleteLeadDistributionRuleAction,
  runLeadDistributionAction,
  saveLeadDistributionPoolAction,
  saveLeadDistributionRuleAction,
  saveLeadDistributionSettingsAction,
} from "@/app/admin/leads/distribution-actions";
import {
  getDistributionStaffName,
  type LeadDistributionRule,
  type LeadDistributionData,
  type LeadDistributionPreview,
} from "@/lib/leads/distribution";

function commaList(values: string[]) {
  return values.join(", ");
}

function StatusNotice({
  result,
  error,
}: {
  result: string;
  error: string;
}) {
  const notice = result === "saved"
    ? "Distribution settings saved."
    : result === "ran"
      ? "The distribution run completed."
      : "";
  const errorMessage = error === "failed"
    ? "The requested change could not be saved. Check the database migration and your access."
    : error === "invalid"
      ? "Some values are invalid. Review the highlighted settings and try again."
      : "";
  if (!notice && !errorMessage) return null;

  return (
    <p
      role={errorMessage ? "alert" : "status"}
      className={`rounded-xl border px-4 py-3 text-sm ${
        errorMessage
          ? "border-red-900 bg-red-950 text-red-200"
          : "border-emerald-900 bg-emerald-950 text-emerald-200"
      }`}
    >
      {errorMessage || notice}
    </p>
  );
}

export function LeadDistributionPage({
  data,
  preview,
  notice,
  error,
}: {
  data: Extract<LeadDistributionData, { ok: true }>;
  preview: LeadDistributionPreview | null;
  notice: string;
  error: string;
}) {
  const poolByStaff = new Map(data.pool.map((entry) => [entry.staff_id, entry]));

  return (
    <div className="lead-workspace space-y-5" data-lead-workspace="distribution">
      <header className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <p className="text-sm font-bold text-[#91a7ff]">CRM · Automated routing</p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-100">Lead Distribution</h2>
          <p className="mt-1 max-w-3xl text-sm text-slate-400">
            Manage the counselor pool, capacity, routing rules, fair assignment and quiet-lead follow-up.
          </p>
        </div>
        <Link href="/admin/leads/centre" className="lead-chip self-start lg:self-auto">
          <ArrowRightLeft aria-hidden="true" className="size-4" />
          Open Lead Centre
        </Link>
      </header>

      <StatusNotice result={notice} error={error} />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric icon={UsersRound} label="Open leads" value={data.counts.total_open} />
        <Metric icon={CircleAlert} label="Unassigned pool" value={data.counts.unassigned_open} />
        <Metric icon={UsersRound} label="Eligible counselors" value={data.pool.filter((entry) => entry.enabled && data.staff.some((person) => person.id === entry.staff_id && person.employment_status === "active")).length} />
        <Metric icon={Clock3} label="Quiet lead threshold" value={`${data.settings.quiet_after_hours}h`} />
      </div>

      <section className="lead-surface rounded-xl border p-5">
        <SectionTitle icon={Bot} title="Distribution settings" description="Choose how new leads are assigned and set the default open-lead cap." />
        <form action={saveLeadDistributionSettingsAction} className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <label className="flex items-center gap-3 rounded-xl border border-slate-700 px-3 py-3 text-sm text-slate-200">
            <input type="checkbox" name="auto_enabled" defaultChecked={data.settings.auto_enabled} className="size-4 accent-indigo-500" />
            <span>
              <span className="block font-semibold">Auto-assign new leads</span>
              <span className="mt-0.5 block text-xs text-slate-400">Assign on lead creation</span>
            </span>
          </label>
          <label className="text-xs font-semibold text-slate-400">
            Assignment method
            <select name="assignment_method" defaultValue={data.settings.assignment_method} className="lead-input mt-1.5">
              <option value="round_robin">Fair turn (round robin)</option>
              <option value="fewest_open">Fewest open leads</option>
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-400">
            Default maximum open leads
            <input type="number" name="max_open_leads" min="1" max="1000" required defaultValue={data.settings.max_open_leads} className="lead-input mt-1.5" />
          </label>
          <div className="flex items-end">
            <button type="submit" className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-[#6179ff] px-4 text-sm font-bold text-white hover:bg-[#5069ee]">
              Save settings
            </button>
          </div>
          <label className="flex items-center gap-3 rounded-xl border border-slate-700 px-3 py-3 text-sm text-slate-200 sm:col-span-2">
            <input type="checkbox" name="quiet_enabled" defaultChecked={data.settings.quiet_enabled} className="size-4 accent-indigo-500" />
            <span>
              <span className="block font-semibold">Reassign quiet leads automatically</span>
              <span className="mt-0.5 block text-xs text-slate-400">Only open leads with no follow-up after the current assignment are considered.</span>
            </span>
          </label>
          <label className="text-xs font-semibold text-slate-400">
            Quiet after (hours)
            <input type="number" name="quiet_after_hours" min="1" max="720" required defaultValue={data.settings.quiet_after_hours} className="lead-input mt-1.5" />
          </label>
          <label className="text-xs font-semibold text-slate-400">
            Maximum quiet reassignments (90 days)
            <input type="number" name="quiet_max_reassignments" min="0" max="20" required defaultValue={data.settings.quiet_max_reassignments} className="lead-input mt-1.5" />
          </label>
        </form>
        <div className={`mt-4 flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
          data.settings.quiet_schedule_ready
            ? "border-emerald-900 bg-emerald-950/50 text-emerald-300"
            : "border-amber-900 bg-amber-950/40 text-amber-200"
        }`}>
          <Clock3 aria-hidden="true" className="size-4" />
          {data.settings.quiet_schedule_ready
            ? "Hourly quiet-lead schedule is configured."
            : "The hourly scheduler is unavailable. Enable pg_cron and apply the migration's schedule block to activate automatic quiet-lead checks."}
        </div>
      </section>

      <section className="lead-surface rounded-xl border p-5">
        <SectionTitle icon={UsersRound} title="Counselor pool" description="Enable staff for routing, set capacity overrides, and add specialization values (comma-separated)." />
        {data.staff.length ? (
          <div className="mt-4 space-y-3">
            {data.staff.map((person) => {
              const entry = poolByStaff.get(person.id);
              const eligibleStatus = person.employment_status === "active";
              return (
                <form key={person.id} action={saveLeadDistributionPoolAction} className="grid gap-3 rounded-xl border border-slate-700 p-3 lg:grid-cols-[minmax(12rem,1fr)_8rem_8rem_repeat(3,minmax(8rem,1fr))_auto] lg:items-end">
                  <input type="hidden" name="staff_id" value={person.id} />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-100">{getDistributionStaffName(person)}</p>
                    <p className="mt-1 text-[11px] text-slate-400">
                      {data.counts.staff.find((count) => count.staff_id === person.id)?.open_leads ?? 0} open leads
                    </p>
                    <p className={`mt-1 text-xs ${eligibleStatus ? "text-emerald-300" : "text-amber-300"}`}>
                      {person.employment_status.replace("_", " ")}{eligibleStatus ? "" : " · currently ineligible"}
                    </p>
                  </div>
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                    <input type="checkbox" name="enabled" defaultChecked={entry?.enabled === true && eligibleStatus} className="size-4 accent-indigo-500" />
                    In pool
                  </label>
                  <label className="text-xs font-semibold text-slate-400">
                    Max open
                    <input type="number" name="max_open_leads" min="1" max="1000" defaultValue={entry?.max_open_leads ?? ""} placeholder="Default" className="lead-input mt-1" />
                  </label>
                  <ListInput label="Destinations" name="destinations" values={entry?.destinations ?? []} placeholder="Australia, Canada" />
                  <ListInput label="Courses" name="courses" values={entry?.courses ?? []} placeholder="Nursing, Business" />
                  <ListInput label="Sources" name="sources" values={entry?.sources ?? []} placeholder="Walk-in, Website" />
                  <button type="submit" className="inline-flex h-9 items-center justify-center rounded-lg border border-slate-600 px-3 text-xs font-semibold text-slate-200 hover:bg-slate-800">
                    Save
                  </button>
                </form>
              );
            })}
          </div>
        ) : (
          <p className="mt-4 rounded-lg border border-amber-900 bg-amber-950/40 p-3 text-sm text-amber-200">No Staff profiles were found. Add active staff before enabling distribution.</p>
        )}
      </section>

      <section className="lead-surface rounded-xl border p-5">
        <SectionTitle icon={ArrowRightLeft} title="Ordered routing rules" description="The first enabled rule that matches the lead is used. A blank condition matches any value." />
        <div className="mt-4 space-y-3">
          {data.rules.map((rule) => (
            <RuleForm key={rule.id} rule={rule} staff={data.staff} />
          ))}
          <RuleForm staff={data.staff} sortOrder={data.rules.length ? Math.max(...data.rules.map((rule) => rule.sort_order)) + 1 : 0} />
        </div>
      </section>

      <section className="lead-surface rounded-xl border p-5">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <SectionTitle icon={Play} title="Run and preview" description="Preview does not write assignments. Manual runs respect eligibility, capacity, specializations and rules." />
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/leads/distribution?preview=1" className="lead-chip">
              <RotateCcw aria-hidden="true" className="size-4" />
              Dry-run preview
            </Link>
            <form action={runLeadDistributionAction}>
              <button type="submit" className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#6179ff] px-3 text-xs font-bold text-white hover:bg-[#5069ee]">
                <Play aria-hidden="true" className="size-4" />
                Run distribution
              </button>
            </form>
            <form action={runLeadDistributionAction}>
              <input type="hidden" name="quiet_only" value="true" />
              <button type="submit" disabled={!data.settings.quiet_enabled} className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-600 px-3 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50">
                <Clock3 aria-hidden="true" className="size-4" />
                Run quiet leads
              </button>
            </form>
          </div>
        </div>
        {preview ? (
          preview.ok ? (
            <div className="mt-4 overflow-x-auto rounded-lg border border-slate-700">
              <table className="w-full min-w-[620px] text-left text-sm">
                <thead className="bg-[#0d1421] text-[10px] uppercase tracking-wider text-slate-500">
                  <tr><th className="px-3 py-2">Lead</th><th className="px-3 py-2">Counselor</th><th className="px-3 py-2">Rule</th><th className="px-3 py-2">Result</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {preview.assignments.map((assignment) => (
                    <tr key={assignment.lead_id}>
                      <td className="px-3 py-2 text-slate-200">{assignment.student_name}</td>
                      <td className="px-3 py-2 text-slate-300">{assignment.assignee_name ?? "No eligible counselor"}</td>
                      <td className="px-3 py-2 text-slate-400">{assignment.rule_name ?? "Default pool"}</td>
                      <td className="px-3 py-2 text-xs text-slate-400">{assignment.outcome}</td>
                    </tr>
                  ))}
                  {!preview.assignments.length ? <tr><td colSpan={4} className="px-3 py-6 text-center text-slate-400">No unassigned open leads to preview.</td></tr> : null}
                </tbody>
              </table>
            </div>
          ) : (
            <p role="alert" className="mt-4 rounded-lg border border-red-900 bg-red-950 p-3 text-sm text-red-200">The dry-run could not be completed. Confirm that the distribution migration is applied and retry.</p>
          )
        ) : null}
      </section>

      <section className="lead-surface overflow-hidden rounded-xl border">
        <div className="border-b border-slate-800 px-5 py-4">
          <h3 className="text-sm font-bold text-slate-100">Recent assignments</h3>
          <p className="mt-1 text-xs text-slate-400">Manual, automatic and quiet-lead assignment history.</p>
        </div>
        {data.history.length ? (
          <ul className="divide-y divide-slate-800">
            {data.history.map((item) => (
              <li key={item.id} className="flex flex-col justify-between gap-2 px-5 py-3 text-sm sm:flex-row sm:items-center">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-200">{item.student_name}</p>
                  <p className="mt-1 text-xs text-slate-400">
                    {item.previous_assignee ? "Reassigned" : "Assigned"} to {item.assignee_name}
                    {item.reason ? ` · ${item.reason}` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2 text-xs text-slate-500">
                  <span className="rounded-full border border-slate-700 px-2 py-1 capitalize">{item.assignment_type}</span>
                  <time dateTime={item.changed_at}>{new Date(item.changed_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</time>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-5 py-8 text-center text-sm text-slate-400">No lead assignments have been recorded yet.</p>
        )}
      </section>
    </div>
  );
}

function Metric({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value: number | string;
}) {
  return (
    <article className="lead-surface rounded-xl border p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-2xl font-bold text-slate-100">{value}</p>
        <Icon aria-hidden="true" className="size-4 text-slate-500" />
      </div>
      <p className="mt-1 text-xs text-slate-400">{label}</p>
    </article>
  );
}

function SectionTitle({
  icon: Icon,
  title,
  description,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#19233a] text-[#91a7ff]">
        <Icon aria-hidden="true" className="size-4" />
      </span>
      <span>
        <h3 className="text-sm font-bold text-slate-100">{title}</h3>
        <p className="mt-1 text-xs text-slate-400">{description}</p>
      </span>
    </div>
  );
}

function ListInput({
  label,
  name,
  values,
  placeholder,
}: {
  label: string;
  name: string;
  values: string[];
  placeholder: string;
}) {
  return (
    <label className="text-xs font-semibold text-slate-400">
      {label}
      <input name={name} defaultValue={commaList(values)} placeholder={placeholder} className="lead-input mt-1" />
    </label>
  );
}

function RuleForm({
  rule,
  staff,
  sortOrder = 0,
}: {
  rule?: LeadDistributionRule;
  staff: Extract<LeadDistributionData, { ok: true }>["staff"];
  sortOrder?: number;
}) {
  const existing = rule;
  return (
    <form action={saveLeadDistributionRuleAction} className="rounded-xl border border-slate-700 p-3">
      {existing ? <input type="hidden" name="rule_id" value={existing.id} /> : null}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <label className="text-xs font-semibold text-slate-400">
          Rule name
          <input name="name" required maxLength={100} defaultValue={existing?.name ?? ""} placeholder="Example: Canada nursing leads" className="lead-input mt-1" />
        </label>
        <label className="text-xs font-semibold text-slate-400">
          Order (lower runs first)
          <input type="number" name="sort_order" min="0" max="10000" required defaultValue={existing?.sort_order ?? sortOrder} className="lead-input mt-1" />
        </label>
        <label className="text-xs font-semibold text-slate-400">
          Source contains
          <input name="match_source" defaultValue={existing?.match_source ?? ""} placeholder="e.g. walk-in" className="lead-input mt-1" />
        </label>
        <label className="text-xs font-semibold text-slate-400">
          Course contains
          <input name="match_course" defaultValue={existing?.match_course ?? ""} placeholder="e.g. nursing" className="lead-input mt-1" />
        </label>
        <label className="text-xs font-semibold text-slate-400">
          Destination contains
          <input name="match_destination" defaultValue={existing?.match_destination ?? ""} placeholder="e.g. Australia" className="lead-input mt-1" />
        </label>
        <label className="text-xs font-semibold text-slate-400 sm:col-span-2">
          Counselor targets
          <select name="target_staff_ids" multiple required defaultValue={existing?.target_staff_ids ?? []} className="lead-input mt-1 min-h-24">
            {staff.map((person) => (
              <option key={person.id} value={person.id}>
                {getDistributionStaffName(person)}{person.employment_status === "active" ? "" : ` (${person.employment_status})`}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 self-end pb-2 text-xs font-semibold text-slate-300">
          <input type="checkbox" name="enabled" defaultChecked={existing?.enabled ?? true} className="size-4 accent-indigo-500" />
          Rule enabled
        </label>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="submit" className="inline-flex h-9 items-center justify-center rounded-lg bg-[#6179ff] px-3 text-xs font-bold text-white hover:bg-[#5069ee]">
          {existing ? "Save rule" : "Add rule"}
        </button>
        {existing ? (
          <button formAction={deleteLeadDistributionRuleAction} name="rule_id" value={existing.id} type="submit" className="inline-flex h-9 items-center justify-center rounded-lg border border-red-900 px-3 text-xs font-semibold text-red-300 hover:bg-red-950">
            Delete rule
          </button>
        ) : null}
      </div>
    </form>
  );
}
