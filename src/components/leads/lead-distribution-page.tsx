import Link from "next/link";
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
import { simulateDistribution } from "@/lib/leads/distribution-simulate";

const SETTINGS_FORM = "distribution-settings";

function commaList(values: string[]) {
  return values.join(", ");
}

function StatusNotice({ result, error }: { result: string; error: string }) {
  const notice =
    result === "saved"
      ? "Distribution settings saved."
      : result === "ran"
        ? "The distribution run completed."
        : "";
  const errorMessage =
    error === "failed"
      ? "The requested change could not be saved. Check the database migration and your access."
      : error === "invalid"
        ? "Some values are invalid. Review the settings and try again."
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

function SectionHead({ title, hint }: { title: string; hint?: string }) {
  return (
    <div>
      <h3 className="text-base font-bold text-[var(--text-primary)]">{title}</h3>
      {hint ? <p className="mt-1 text-sm text-slate-400">{hint}</p> : null}
    </div>
  );
}

export function LeadDistributionPage({
  data,
  preview,
  notice,
  error,
  trySource = "",
  tryCourse = "",
}: {
  data: Extract<LeadDistributionData, { ok: true }>;
  preview: LeadDistributionPreview | null;
  notice: string;
  error: string;
  trySource?: string;
  tryCourse?: string;
}) {
  const poolByStaff = new Map(data.pool.map((entry) => [entry.staff_id, entry]));
  const openByStaff = new Map(data.counts.staff.map((item) => [item.staff_id, item.open_leads]));
  const auto = data.settings.auto_enabled;
  const simulation = trySource || tryCourse ? simulateDistribution(data, { source: trySource, course: tryCourse }) : null;

  return (
    <div className="lead-workspace space-y-5" data-lead-workspace="distribution">
      {/* One hidden form that every settings input points to with form="distribution-settings" */}
      <form id={SETTINGS_FORM} action={saveLeadDistributionSettingsAction} />

      <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div>
          <h2 className="text-xl font-bold text-[var(--text-primary)]">Lead Distribution</h2>
          <p className="mt-1 text-sm text-slate-400">
            New leads go to the right counsellor automatically — fair turns, rules, caps, and no leads for people on leave.
          </p>
        </div>
        <button
          type="submit"
          form={SETTINGS_FORM}
          className="inline-flex h-9 items-center justify-center rounded-lg bg-[#6179ff] px-5 text-sm font-bold text-white hover:bg-[#5069ee]"
        >
          Save
        </button>
      </header>

      <StatusNotice result={notice} error={error} />

      {/* Auto-distribution switch */}
      <section className="lead-surface rounded-xl border p-5">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-3 text-base font-bold text-[var(--text-primary)]">
            <input
              type="checkbox"
              name="auto_enabled"
              form={SETTINGS_FORM}
              defaultChecked={auto}
              className="size-5 accent-indigo-500"
            />
            <span>
              Auto-distribution is{" "}
              <span className={auto ? "text-emerald-400" : "text-orange-400"}>{auto ? "ON" : "OFF"}</span>
            </span>
          </label>
          <span className="rounded-lg border border-[var(--border)] bg-[#0d1421] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)]">
            {data.counts.unassigned_open} new {data.counts.unassigned_open === 1 ? "lead" : "leads"} waiting for an owner
          </span>
          <div className="flex flex-wrap gap-2 sm:ml-auto">
            <form action={runLeadDistributionAction}>
              <button type="submit" className="lead-chip">
                Give waiting leads an owner now
              </button>
            </form>
            <form action={runLeadDistributionAction}>
              <input type="hidden" name="quiet_only" value="true" />
              <button
                type="submit"
                disabled={!data.settings.quiet_enabled}
                title={data.settings.quiet_enabled ? undefined : "Turn on quiet leads (section 4) and save first"}
                className="lead-chip disabled:cursor-not-allowed disabled:opacity-50"
              >
                Move quiet leads on now
              </button>
            </form>
          </div>
        </div>
        <p className="mt-3 text-sm text-slate-400">
          While it is off, new leads stay unowned until someone assigns them. Set up the team below, test it, then turn it
          on, and press Save.
        </p>
      </section>

      {/* 1 · Team pool */}
      <section className="lead-surface rounded-xl border p-5">
        <SectionHead
          title="1 · Team pool"
          hint="Who can receive leads. “Max open” stops someone getting more than that many unfinished leads. Limiting a person to courses or sources makes them a specialist — leads that nobody specialises in go to everyone."
        />
        <label className="mt-4 inline-flex items-center gap-2 text-xs font-semibold text-slate-400">
          Default max open
          <input
            type="number"
            name="max_open_leads"
            form={SETTINGS_FORM}
            min="1"
            max="1000"
            required
            defaultValue={data.settings.max_open_leads}
            className="lead-input w-24"
          />
        </label>

        {data.staff.length ? (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <tr className="border-b border-slate-800">
                  <th className="py-2 pr-3">Counsellor</th>
                  <th className="px-3 py-2">Takes leads</th>
                  <th className="px-3 py-2">Max open</th>
                  <th className="px-3 py-2">Only these courses</th>
                  <th className="px-3 py-2">Only these sources</th>
                  <th className="px-3 py-2">Open now</th>
                  <th className="py-2 pl-3 text-right">
                    <span className="sr-only">Save</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {data.staff.map((person) => {
                  const entry = poolByStaff.get(person.id);
                  const eligible = person.employment_status === "active";
                  const formId = `pool-${person.id}`;
                  const open = openByStaff.get(person.id) ?? 0;
                  const limit = entry?.max_open_leads ?? data.settings.max_open_leads;
                  const percent = Math.min(100, Math.round((open / Math.max(1, limit)) * 100));
                  const inPool = entry?.enabled === true && eligible;
                  return (
                    <tr key={person.id} className="align-middle">
                      <td className="py-3 pr-3">
                        <p className="font-bold text-[var(--text-primary)]">{getDistributionStaffName(person)}</p>
                        <p className={`text-xs ${eligible ? "text-slate-400" : "text-amber-300"}`}>
                          {eligible ? person.job_title || "Active" : `${person.employment_status.replace("_", " ")} · not eligible`}
                        </p>
                        <form id={formId} action={saveLeadDistributionPoolAction} />
                        <input type="hidden" name="staff_id" value={person.id} form={formId} />
                      </td>
                      <td className="px-3 py-3">
                        <label className="flex items-center gap-1.5 text-sm text-[var(--text-primary)]">
                          <input
                            type="checkbox"
                            name="enabled"
                            form={formId}
                            defaultChecked={inPool}
                            className="peer size-4 accent-indigo-500"
                          />
                          <span className="peer-checked:hidden">no</span>
                          <span className="hidden peer-checked:inline">yes</span>
                        </label>
                      </td>
                      <td className="px-3 py-3">
                        <input
                          type="number"
                          name="max_open_leads"
                          form={formId}
                          min="1"
                          max="1000"
                          defaultValue={entry?.max_open_leads ?? ""}
                          placeholder={inPool ? "Default" : "—"}
                          className="lead-input w-24"
                        />
                      </td>
                      <td className="px-3 py-3">
                        <input
                          name="courses"
                          form={formId}
                          defaultValue={commaList(entry?.courses ?? [])}
                          placeholder="Any"
                          className="lead-input"
                        />
                      </td>
                      <td className="px-3 py-3">
                        <input
                          name="sources"
                          form={formId}
                          defaultValue={commaList(entry?.sources ?? [])}
                          placeholder="Any"
                          className="lead-input"
                        />
                      </td>
                      <td className="min-w-32 px-3 py-3">
                        <p className="text-sm font-semibold text-[var(--text-primary)]">{open}</p>
                        <div className="mt-1 h-1.5 w-full rounded-full bg-slate-800">
                          <div
                            className={`h-1.5 rounded-full ${percent >= 100 ? "bg-red-500" : "bg-indigo-500"}`}
                            style={{ width: `${percent}%` }}
                          />
                        </div>
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <button
                          type="submit"
                          form={formId}
                          className="inline-flex h-8 items-center rounded-lg border border-slate-600 px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                        >
                          Save
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-4 rounded-lg border border-amber-900 bg-amber-950/40 p-3 text-sm text-amber-200">
            No Staff profiles were found. Add active staff before enabling distribution.
          </p>
        )}
        <p className="mt-3 text-xs text-slate-500">Each row has its own Save button. The top Save button saves the settings (switch, method, limits, quiet leads).</p>
      </section>

      {/* 2 · Rules */}
      <section className="lead-surface rounded-xl border p-5">
        <SectionHead
          title="2 · Rules — the first rule that matches decides"
          hint="For example: “Facebook ads → Bina and Chamara”, “nursing → Dilan”. Leads that match no rule use the default below."
        />
        <div className="mt-4 space-y-3">
          {data.rules.map((rule) => (
            <RuleForm key={rule.id} rule={rule} staff={data.staff} />
          ))}
          <details className="group">
            <summary className="lead-chip cursor-pointer list-none">+ Add a rule</summary>
            <div className="mt-3">
              <RuleForm
                staff={data.staff}
                sortOrder={data.rules.length ? Math.max(...data.rules.map((rule) => rule.sort_order)) + 1 : 0}
              />
            </div>
          </details>
        </div>
      </section>

      {/* 3 · Default way */}
      <section className="lead-surface rounded-xl border p-5">
        <SectionHead title="3 · Default way of choosing" hint="Used for leads that match no rule." />
        <div className="mt-3 flex flex-col gap-3 text-sm text-[var(--text-primary)] sm:flex-row sm:gap-8">
          <label className="flex items-center gap-2">
            <input
              type="radio"
              name="assignment_method"
              value="round_robin"
              form={SETTINGS_FORM}
              defaultChecked={data.settings.assignment_method === "round_robin"}
              className="size-4 accent-indigo-500"
            />
            <span>
              <strong>Fair turns</strong> — everyone in the pool gets the next lead in order
            </span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="radio"
              name="assignment_method"
              value="fewest_open"
              form={SETTINGS_FORM}
              defaultChecked={data.settings.assignment_method === "fewest_open"}
              className="size-4 accent-indigo-500"
            />
            <span>
              <strong>Fewest open leads</strong> — the next lead goes to whoever is least busy
            </span>
          </label>
        </div>
      </section>

      {/* 4 · Quiet leads */}
      <section className="lead-surface rounded-xl border p-5">
        <SectionHead
          title="4 · Quiet leads"
          hint="If a new lead has had no call, message or note, move it to someone else so it does not sit."
        />
        <label className="mt-3 flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
          <input
            type="checkbox"
            name="quiet_enabled"
            form={SETTINGS_FORM}
            defaultChecked={data.settings.quiet_enabled}
            className="size-4 accent-indigo-500"
          />
          Move quiet leads to the next person
        </label>
        <div className="mt-3 grid max-w-md grid-cols-2 gap-3">
          <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
            After (hours)
            <input
              type="number"
              name="quiet_after_hours"
              form={SETTINGS_FORM}
              min="1"
              max="720"
              required
              defaultValue={data.settings.quiet_after_hours}
              className="lead-input mt-1 normal-case"
            />
          </label>
          <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
            At most (times per lead)
            <input
              type="number"
              name="quiet_max_reassignments"
              form={SETTINGS_FORM}
              min="0"
              max="20"
              required
              defaultValue={data.settings.quiet_max_reassignments}
              className="lead-input mt-1 normal-case"
            />
          </label>
        </div>
        <p
          className={`mt-3 text-xs ${data.settings.quiet_schedule_ready ? "text-emerald-300" : "text-amber-300"}`}
        >
          {data.settings.quiet_schedule_ready
            ? "Runs when you press “Move quiet leads on now”, and automatically every hour."
            : "Runs when you press “Move quiet leads on now”. The hourly schedule is not set up (pg_cron is unavailable)."}
        </p>
      </section>

      {/* Try it */}
      <section className="lead-surface rounded-xl border p-5">
        <SectionHead title="Try it" hint="See who the current settings would pick for a lead — nothing is assigned." />
        <form action="/admin/leads/distribution" method="get" className="mt-3 flex flex-wrap items-center gap-2">
          <input name="try_source" defaultValue={trySource} placeholder="Source, e.g. Facebook Lead Ad" className="lead-input w-full sm:w-64" />
          <input name="try_course" defaultValue={tryCourse} placeholder="Course, e.g. Nursing" className="lead-input w-full sm:w-64" />
          <button type="submit" className="lead-chip">
            Who would get it?
          </button>
          <Link href="/admin/leads/distribution?preview=1" className="lead-chip">
            Preview waiting leads
          </Link>
        </form>
        {simulation ? (
          <div className="mt-3 rounded-lg border border-[var(--border)] bg-[#0d1421] px-4 py-3 text-sm">
            <p className="font-bold text-[var(--text-primary)]">
              {simulation.assignee ? `→ ${simulation.assignee}` : "No one available"}
            </p>
            <p className="mt-1 text-xs text-slate-400">{simulation.message}</p>
          </div>
        ) : null}
        {preview ? (
          preview.ok ? (
            <div className="mt-4 overflow-x-auto rounded-lg border border-[var(--border)]">
              <table className="w-full min-w-[620px] text-left text-sm">
                <thead className="bg-[#0d1421] text-[10px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Lead</th>
                    <th className="px-3 py-2">Counsellor</th>
                    <th className="px-3 py-2">Rule</th>
                    <th className="px-3 py-2">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {preview.assignments.map((assignment) => (
                    <tr key={assignment.lead_id}>
                      <td className="px-3 py-2 text-[var(--text-primary)]">{assignment.student_name}</td>
                      <td className="px-3 py-2 text-slate-300">{assignment.assignee_name ?? "No eligible counsellor"}</td>
                      <td className="px-3 py-2 text-slate-400">{assignment.rule_name ?? "Default pool"}</td>
                      <td className="px-3 py-2 text-xs text-slate-400">{assignment.outcome}</td>
                    </tr>
                  ))}
                  {!preview.assignments.length ? (
                    <tr>
                      <td colSpan={4} className="px-3 py-6 text-center text-slate-400">
                        No unassigned open leads to preview.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          ) : (
            <p role="alert" className="mt-4 rounded-lg border border-red-900 bg-red-950 p-3 text-sm text-red-200">
              The preview could not be completed. Confirm that the distribution migration is applied and retry.
            </p>
          )
        ) : null}
      </section>

      {/* Recent assignments */}
      <section className="lead-surface overflow-hidden rounded-xl border">
        <div className="px-5 py-4">
          <h3 className="text-base font-bold text-[var(--text-primary)]">Recent assignments</h3>
          {data.history.length === 0 ? (
            <p className="mt-1 text-sm text-slate-400">Nothing has been assigned automatically yet.</p>
          ) : null}
        </div>
        {data.history.length ? (
          <ul className="divide-y divide-slate-800 border-t border-slate-800">
            {data.history.map((item) => (
              <li key={item.id} className="flex flex-col justify-between gap-2 px-5 py-3 text-sm sm:flex-row sm:items-center">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-[var(--text-primary)]">{item.student_name}</p>
                  <p className="mt-1 text-xs text-slate-400">
                    {item.previous_assignee ? "Reassigned" : "Assigned"} to {item.assignee_name}
                    {item.reason ? ` · ${item.reason}` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2 text-xs text-slate-500">
                  <span className="rounded-full border border-[var(--border)] px-2 py-1 capitalize">{item.assignment_type}</span>
                  <time dateTime={item.changed_at}>
                    {new Date(item.changed_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}
                  </time>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </div>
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
    <form action={saveLeadDistributionRuleAction} className="rounded-xl border border-[var(--border)] p-3">
      {existing ? <input type="hidden" name="rule_id" value={existing.id} /> : null}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <label className="text-xs font-semibold text-slate-400">
          Rule name
          <input name="name" required maxLength={100} defaultValue={existing?.name ?? ""} placeholder="Example: Facebook ads → Bina" className="lead-input mt-1" />
        </label>
        <label className="text-xs font-semibold text-slate-400">
          Order (lower runs first)
          <input type="number" name="sort_order" min="0" max="10000" required defaultValue={existing?.sort_order ?? sortOrder} className="lead-input mt-1" />
        </label>
        <label className="text-xs font-semibold text-slate-400">
          Source contains
          <input name="match_source" defaultValue={existing?.match_source ?? ""} placeholder="e.g. facebook" className="lead-input mt-1" />
        </label>
        <label className="text-xs font-semibold text-slate-400">
          Course contains
          <input name="match_course" defaultValue={existing?.match_course ?? ""} placeholder="e.g. nursing" className="lead-input mt-1" />
        </label>
        <label className="text-xs font-semibold text-slate-400 sm:col-span-2">
          Counsellor targets (Ctrl + click for many)
          <select name="target_staff_ids" multiple required defaultValue={existing?.target_staff_ids ?? []} className="lead-input mt-1 min-h-24">
            {staff.map((person) => (
              <option key={person.id} value={person.id}>
                {getDistributionStaffName(person)}
                {person.employment_status === "active" ? "" : ` (${person.employment_status})`}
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
          <button
            formAction={deleteLeadDistributionRuleAction}
            name="rule_id"
            value={existing.id}
            type="submit"
            className="inline-flex h-9 items-center justify-center rounded-lg border border-red-900 px-3 text-xs font-semibold text-red-300 hover:bg-red-950"
          >
            Delete rule
          </button>
        ) : null}
      </div>
    </form>
  );
}