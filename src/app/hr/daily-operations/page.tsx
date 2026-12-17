"use client";

import { useMemo, useState } from "react";

export const instant = false;

type Col = "todo" | "progress" | "done";
type Task = { id: number; title: string; assignee: string; when: string; col: Col };

const INITIAL: Task[] = [];

const COLUMNS: { key: Col; label: string; accent: string; badge: string }[] = [
  { key: "todo", label: "To Do", accent: "text-sky-700", badge: "bg-sky-100 text-sky-800" },
  { key: "progress", label: "In Progress", accent: "text-amber-800", badge: "bg-amber-100 text-amber-950" },
  { key: "done", label: "Done Today", accent: "text-emerald-700", badge: "bg-emerald-100 text-emerald-900" },
];

export default function DailyOperationsPage() {
  const [tasks, setTasks] = useState<Task[]>(INITIAL);
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState("");
  const [assignee, setAssignee] = useState("");
  const [staffFilter, setStaffFilter] = useState("all");

  const today = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  const staffNames = useMemo(
    () => ["all", ...Array.from(new Set(tasks.map((t) => t.assignee))).sort()],
    [tasks],
  );

  const visible = tasks.filter((t) => staffFilter === "all" || t.assignee === staffFilter);

  const addTask = () => {
    if (!title.trim()) return;
    setTasks((t) => [
      ...t,
      {
        id: Date.now(),
        title: title.trim(),
        assignee: assignee.trim() || "Unassigned",
        when: "Today",
        col: "todo",
      },
    ]);
    setTitle("");
    setAssignee("");
    setShowForm(false);
  };

  const move = (id: number, col: Col) =>
    setTasks((t) => t.map((x) => (x.id === id ? { ...x, col } : x)));

  return (
    <div className="space-y-5 text-[var(--text-primary)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">Daily Operations</h1>
          <p className="mt-1 text-sm font-medium text-[var(--text-secondary)]">
            Team Trello-style board · {today}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((s) => !s)}
          className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-600"
        >
          + Assign Task
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {staffNames.map((name) => (
          <button
            key={name}
            type="button"
            onClick={() => setStaffFilter(name)}
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
              staffFilter === name
                ? "border-sky-500 bg-sky-500 text-white"
                : "border-[var(--border)] bg-[var(--bg-card)] text-[var(--text-primary)] hover:border-sky-400"
            }`}
          >
            {name === "all" ? "All staff" : name}
          </button>
        ))}
      </div>

      {showForm ? (
        <div className="flex flex-wrap gap-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Task title"
            className="min-w-[14rem] flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)]"
          />
          <input
            value={assignee}
            onChange={(e) => setAssignee(e.target.value)}
            placeholder="Assign to staff"
            className="rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)]"
          />
          <button
            type="button"
            onClick={addTask}
            className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-600"
          >
            Add
          </button>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        {COLUMNS.map((c) => {
          const items = visible.filter((t) => t.col === c.key);
          return (
            <section
              key={c.key}
              className="rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] p-3 shadow-sm"
            >
              <h2 className={`mb-3 flex items-center justify-between text-sm font-bold ${c.accent}`}>
                <span>{c.label}</span>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${c.badge}`}>
                  {items.length}
                </span>
              </h2>
              <div className="space-y-2.5">
                {items.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg-card)] px-3 py-6 text-center text-xs text-[var(--text-muted)]">
                    No cards
                  </p>
                ) : (
                  items.map((t) => (
                    <article
                      key={t.id}
                      className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-3 shadow-sm"
                    >
                      <p className="text-sm font-semibold text-[var(--text-primary)]">{t.title}</p>
                      <p className="mt-1 text-xs font-medium text-[var(--text-secondary)]">
                        {t.assignee} · {t.when}
                      </p>
                      <select
                        value={t.col}
                        onChange={(e) => move(t.id, e.target.value as Col)}
                        className="mt-2 w-full rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs font-medium text-[var(--text-primary)]"
                      >
                        <option value="todo">To Do</option>
                        <option value="progress">In Progress</option>
                        <option value="done">Done</option>
                      </select>
                    </article>
                  ))
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
