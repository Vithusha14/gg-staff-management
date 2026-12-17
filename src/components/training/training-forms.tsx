"use client";

import { useActionState } from "react";
import {
  createTrainingModuleAction,
  setTrainingModuleActiveAction,
  updateTrainingProgressAction,
  type TrainingActionState,
} from "@/app/training-actions";
import { POSITION_CATALOG } from "@/lib/positions/catalog";
import { TRAINING_CATEGORIES, TRAINING_STATUSES } from "@/lib/training/constants";

const initial: TrainingActionState = {};
const input =
  "h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-3 text-sm outline-none focus:border-sky-500";
const area = `${input} h-auto py-2`;
const btn =
  "inline-flex h-10 items-center rounded-xl bg-sky-600 px-4 text-sm font-bold text-white hover:bg-sky-500 disabled:opacity-60";
const btnGhost =
  "inline-flex h-9 items-center rounded-xl border border-[var(--border)] px-3 text-xs font-bold hover:border-sky-400 disabled:opacity-60";

function Msg({ state }: { state: TrainingActionState }) {
  if (!state.message) return null;
  return (
    <p
      role={state.status === "error" ? "alert" : "status"}
      className={`text-sm font-medium ${state.status === "error" ? "text-rose-700" : "text-emerald-700"}`}
    >
      {state.message}
    </p>
  );
}

const cap = (v: string) => v.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

export function TrainingModuleForm() {
  const [state, action, pending] = useActionState(createTrainingModuleAction, initial);
  return (
    <form action={action} className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
      <h3 className="text-sm font-bold">New training module</h3>
      <input name="title" required placeholder="Title" className={input} />
      <textarea name="description" rows={3} placeholder="Description / what to learn" className={area} />
      <div className="grid gap-3 sm:grid-cols-2">
        <select name="category" defaultValue="onboarding" className={input} aria-label="Category">
          {TRAINING_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {cap(c)}
            </option>
          ))}
        </select>
        <input type="number" name="duration_minutes" min={1} placeholder="Duration (minutes)" className={input} />
        <label className="block space-y-1 text-xs font-semibold text-[var(--text-muted)]">
          Due date
          <input type="date" name="due_date" className={input} />
        </label>
        <label className="flex items-end gap-2 pb-2 text-sm font-semibold">
          <input type="checkbox" name="is_mandatory" /> Mandatory
        </label>
      </div>
      <input name="content_url" placeholder="Material link (video, doc, course) — optional" className={input} />
      <fieldset>
        <legend className="mb-1 text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">
          Audience (leave empty for everyone)
        </legend>
        <div className="grid gap-1 sm:grid-cols-2">
          {POSITION_CATALOG.map((p) => (
            <label key={p.code} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="audience_positions" value={p.code} />
              {p.name}
            </label>
          ))}
        </div>
      </fieldset>
      <button type="submit" disabled={pending} className={btn}>
        {pending ? "Saving…" : "Create module"}
      </button>
      <Msg state={state} />
    </form>
  );
}

export function TrainingProgressForm({
  moduleId,
  status,
  notes,
}: {
  moduleId: string;
  status: string;
  notes: string | null;
}) {
  const [state, action, pending] = useActionState(updateTrainingProgressAction, initial);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="module_id" value={moduleId} />
      <select name="status" defaultValue={status} className={`${input} max-w-40`} aria-label="Progress">
        {TRAINING_STATUSES.map((s) => (
          <option key={s} value={s}>
            {cap(s)}
          </option>
        ))}
      </select>
      <input name="notes" defaultValue={notes ?? ""} placeholder="Notes (optional)" className={`${input} max-w-60`} />
      <button type="submit" disabled={pending} className={btnGhost}>
        Save
      </button>
      <Msg state={state} />
    </form>
  );
}

export function TrainingActiveToggle({ id, active }: { id: string; active: boolean }) {
  const [, action, pending] = useActionState(setTrainingModuleActiveAction, initial);
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="is_active" value={active ? "false" : "true"} />
      <button type="submit" disabled={pending} className={btnGhost}>
        {active ? "Archive" : "Restore"}
      </button>
    </form>
  );
}
