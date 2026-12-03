"use client";

import { useActionState } from "react";
import {
  createTaskAction,
  updateTaskProgressAction,
  type TaskActionState,
} from "@/app/task-actions";

const initialState: TaskActionState = {};
const inputClass =
  "mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100";

function FormMessage({ state }: { state: TaskActionState }) {
  if (!state.message) return null;
  return (
    <p
      role={state.status === "success" ? "status" : "alert"}
      className={state.status === "success" ? "text-sm text-emerald-700" : "text-sm text-red-700"}
    >
      {state.message}
    </p>
  );
}

export function CreateTaskForm({
  role,
  staffOptions,
}: {
  role: "admin" | "staff";
  staffOptions: { id: string; name: string }[];
}) {
  const [state, formAction, pending] = useActionState(createTaskAction, initialState);
  return (
    <form action={formAction} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h3 className="font-bold text-slate-900">Create a task</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium text-slate-700">
          Task title
          <input name="title" required maxLength={160} className={inputClass} />
        </label>
        <label className="text-sm font-medium text-slate-700">
          Priority
          <select name="priority" defaultValue="normal" className={inputClass}>
            <option value="low">Low</option>
            <option value="normal">Normal</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">
          Due date
          <input name="due_at" type="datetime-local" className={inputClass} />
        </label>
        {role === "admin" ? (
          <label className="text-sm font-medium text-slate-700">
            Assign to active Staff
            <select name="assigned_to" defaultValue="" className={inputClass}>
              <option value="">Unassigned</option>
              {staffOptions.map((staff) => (
                <option key={staff.id} value={staff.id}>{staff.name}</option>
              ))}
            </select>
          </label>
        ) : null}
      </div>
      <label className="block text-sm font-medium text-slate-700">
        Description
        <textarea name="description" rows={3} maxLength={2000} className={inputClass} />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className="rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-sky-800 disabled:opacity-60">
          {pending ? "Creating..." : "Create task"}
        </button>
        <FormMessage state={state} />
      </div>
    </form>
  );
}

export function TaskProgressForm({
  id,
  status,
  progress,
}: {
  id: string;
  status: string;
  progress: number;
}) {
  const [state, formAction, pending] = useActionState(updateTaskProgressAction, initialState);
  return (
    <form action={formAction} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="id" value={id} />
      <label className="text-xs font-semibold text-slate-600">
        Status
        <select name="status" defaultValue={status} className={inputClass}>
          <option value="todo">To do</option>
          <option value="in_progress">In progress</option>
          <option value="blocked">Blocked</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </label>
      <label className="text-xs font-semibold text-slate-600">
        Progress %
        <input name="progress" type="number" min={0} max={100} defaultValue={progress} className={`${inputClass} w-24`} />
      </label>
      <button type="submit" disabled={pending} className="rounded-lg border border-slate-200 px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
        {pending ? "Saving..." : "Update"}
      </button>
      <FormMessage state={state} />
    </form>
  );
}
