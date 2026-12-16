import { SectionHeading } from "@/components/dashboard/section-heading";
import { StatusPill } from "@/components/portal/status-pill";
import {
  TrainingActiveToggle,
  TrainingModuleForm,
  TrainingProgressForm,
} from "@/components/training/training-forms";
import type { AuthenticatedProfile } from "@/lib/auth/types";
import { getPositionLabel } from "@/lib/positions/catalog";
import { createClient } from "@/lib/supabase/server";

type ModuleRow = {
  id: string;
  title: string;
  description: string | null;
  category: string;
  content_url: string | null;
  duration_minutes: number | null;
  is_mandatory: boolean;
  audience_positions: string[];
  due_date: string | null;
  is_active: boolean;
};

/**
 * Shared Training module used by Staff, HR Manager and Admin (and therefore all 12 positions).
 * HR Manager / Admin additionally see creation, archive and completion tracking.
 */
export async function TrainingWorkspace({ profile }: { profile: AuthenticatedProfile }) {
  const canManage = profile.role === "admin" || profile.role === "hr_manager";
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("training_modules")
    .select(
      "id, title, description, category, content_url, duration_minutes, is_mandatory, audience_positions, due_date, is_active",
    )
    .order("is_mandatory", { ascending: false })
    .order("due_date", { ascending: true, nullsFirst: false })
    .limit(200);

  const modules: ModuleRow[] = (data ?? []).map((m) => ({
    id: String(m.id),
    title: String(m.title),
    description: m.description == null ? null : String(m.description),
    category: String(m.category),
    content_url: m.content_url == null ? null : String(m.content_url),
    duration_minutes: m.duration_minutes == null ? null : Number(m.duration_minutes),
    is_mandatory: Boolean(m.is_mandatory),
    audience_positions: Array.isArray(m.audience_positions) ? m.audience_positions.map(String) : [],
    due_date: m.due_date == null ? null : String(m.due_date),
    is_active: Boolean(m.is_active),
  }));

  const visible = modules.filter((m) => {
    if (canManage) return true;
    if (!m.is_active) return false;
    return (
      m.audience_positions.length === 0 ||
      (profile.positionCode ? m.audience_positions.includes(profile.positionCode) : false)
    );
  });

  const progressQuery = canManage
    ? supabase.from("training_progress").select("module_id, profile_id, status, notes")
    : supabase.from("training_progress").select("module_id, profile_id, status, notes").eq("profile_id", profile.id);
  const { data: progress } = await progressQuery;
  const mine = new Map<string, { status: string; notes: string | null }>();
  const completedBy = new Map<string, number>();
  for (const p of progress ?? []) {
    if (String(p.profile_id) === profile.id) {
      mine.set(String(p.module_id), { status: String(p.status), notes: p.notes == null ? null : String(p.notes) });
    }
    if (p.status === "completed") {
      completedBy.set(String(p.module_id), (completedBy.get(String(p.module_id)) ?? 0) + 1);
    }
  }

  let headcountByPosition = new Map<string, number>();
  let totalHeadcount = 0;
  if (canManage) {
    const { data: people } = await supabase
      .from("profiles")
      .select("position_code")
      .in("role", ["staff", "hr_manager"])
      .eq("employment_status", "active");
    for (const p of people ?? []) {
      totalHeadcount += 1;
      const code = String(p.position_code ?? "");
      headcountByPosition.set(code, (headcountByPosition.get(code) ?? 0) + 1);
    }
  }
  headcountByPosition = new Map(headcountByPosition);

  const today = new Date().toISOString().slice(0, 10);
  const required = visible.filter((m) => m.is_active && m.is_mandatory);
  const requiredDone = required.filter((m) => mine.get(m.id)?.status === "completed").length;

  function assigned(m: ModuleRow) {
    if (m.audience_positions.length === 0) return totalHeadcount;
    return m.audience_positions.reduce((sum, code) => sum + (headcountByPosition.get(code) ?? 0), 0);
  }

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Learning"
        title="Training"
        description={
          canManage
            ? "Create training for the whole company or specific positions and track completion."
            : "Training assigned to you and your position. Update your progress as you go."
        }
      />
      {error ? (
        <p role="alert" className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          {error.message}. Apply migration 20261216090000_final_position_portal_completion.sql in Supabase.
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <Tile label="Modules available" value={visible.filter((m) => m.is_active).length} />
        <Tile label="Mandatory completed" value={`${requiredDone} / ${required.length}`} />
        <Tile
          label="Overdue"
          value={
            visible.filter(
              (m) =>
                m.is_active &&
                m.due_date &&
                m.due_date < today &&
                mine.get(m.id)?.status !== "completed",
            ).length
          }
        />
      </div>

      <div className={canManage ? "grid gap-5 xl:grid-cols-[0.8fr_1.2fr]" : ""}>
        {canManage ? <TrainingModuleForm /> : null}
        <ul className="space-y-3">
          {visible.length === 0 ? (
            <li className="rounded-2xl border border-dashed border-[var(--border)] px-4 py-10 text-center text-sm text-[var(--text-muted)]">
              No training assigned yet.
            </li>
          ) : null}
          {visible.map((m) => {
            const my = mine.get(m.id);
            const overdue = m.due_date && m.due_date < today && my?.status !== "completed";
            return (
              <li
                key={m.id}
                className={`space-y-3 rounded-2xl border bg-[var(--bg-card)] p-4 ${
                  m.is_active ? "border-[var(--border)]" : "border-dashed border-[var(--border)] opacity-70"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold">{m.title}</h3>
                    <p className="text-xs capitalize text-[var(--text-muted)]">
                      {m.category}
                      {m.duration_minutes ? ` · ${m.duration_minutes} min` : ""}
                      {m.due_date ? ` · Due ${m.due_date}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {m.is_mandatory ? <StatusPill value="mandatory" tone="warn" /> : null}
                    {overdue ? <StatusPill value="overdue" /> : null}
                    {!m.is_active ? <StatusPill value="archived" /> : null}
                    <StatusPill value={my?.status ?? "not_started"} tone={my?.status === "completed" ? "good" : "muted"} />
                  </div>
                </div>
                {m.description ? <p className="text-sm text-[var(--text-secondary)]">{m.description}</p> : null}
                {m.content_url ? (
                  <a
                    href={m.content_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-block text-sm font-semibold text-sky-700 hover:underline dark:text-sky-300"
                  >
                    Open material
                  </a>
                ) : null}
                <p className="text-xs text-[var(--text-muted)]">
                  Audience:{" "}
                  {m.audience_positions.length === 0
                    ? "Everyone"
                    : m.audience_positions.map((c) => getPositionLabel(c)).join(", ")}
                </p>
                {m.is_active ? (
                  <TrainingProgressForm moduleId={m.id} status={my?.status ?? "not_started"} notes={my?.notes ?? null} />
                ) : null}
                {canManage ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-3 text-xs">
                    <span className="font-semibold">
                      Completed: {completedBy.get(m.id) ?? 0} / {assigned(m)}
                    </span>
                    <TrainingActiveToggle id={m.id} active={m.is_active} />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

function Tile({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
      <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">{label}</p>
      <p className="mt-2 text-2xl font-bold tabular-nums">{value}</p>
    </div>
  );
}
