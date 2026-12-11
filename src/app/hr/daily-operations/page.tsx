"use client";

import { useState } from "react";
type Col = "todo" | "progress" | "done";
type Task = { id: number; title: string; meta: string; col: Col };

const INITIAL: Task[] = [
  { id: 1, title: "Call Amina re: IELTS", meta: "Sukaina · Today", col: "todo" },
  { id: 2, title: "Submit Dilshan docs to Monash", meta: "Thasbiha · Today", col: "todo" },
  { id: 3, title: "Post Instagram reel", meta: "Binupa · Today", col: "todo" },
  { id: 4, title: "Prepare RMIT appeal letter", meta: "Thasbiha · Started May 7", col: "progress" },
  { id: 5, title: "Update student database", meta: "Umair · Ongoing", col: "progress" },
  { id: 6, title: "Morning standup", meta: "All team · 9:00 AM", col: "done" },
];

const COLUMNS: { key: Col; label: string; color: string }[] = [
  { key: "todo", label: "To Do", color: "text-blue-400" },
  { key: "progress", label: "In Progress", color: "text-orange-400" },
  { key: "done", label: "Done Today", color: "text-green-400" },
];

export default function DailyOperationsPage() {
  const [tasks, setTasks] = useState<Task[]>(INITIAL);
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState("");
  const [assignee, setAssignee] = useState("");

  const today = new Date().toLocaleDateString("en-US", {
    weekday: "long", month: "long", day: "numeric",
  });

  const addTask = () => {
    if (!title.trim()) return;
    setTasks((t) => [
      ...t,
      { id: Date.now(), title, meta: `${assignee || "Unassigned"} · Today`, col: "todo" },
    ]);
    setTitle("");
    setAssignee("");
    setShowForm(false);
  };

  const move = (id: number, col: Col) =>
    setTasks((t) => t.map((x) => (x.id === id ? { ...x, col } : x)));

  return (
    <div className="p-6 text-white">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold">Daily Operations</h1>
          <p className="text-sm text-gray-400">Team task board - {today}</p>
        </div>
        <button
          onClick={() => setShowForm((s) => !s)}
          className="rounded-lg bg-sky-500 px-4 py-2 font-medium text-white hover:bg-sky-600"
        >
          + Assign Task
        </button>
      </div>

      {showForm && (
        <div className="mt-4 flex flex-wrap gap-3 rounded-xl border border-white/10 bg-[#0d1117] p-4">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Task title"
            className="flex-1 rounded-lg border border-white/10 bg-transparent px-3 py-2"
          />
          <input
            value={assignee}
            onChange={(e) => setAssignee(e.target.value)}
            placeholder="Assign to"
            className="rounded-lg border border-white/10 bg-transparent px-3 py-2"
          />
          <button onClick={addTask} className="rounded-lg bg-sky-500 px-4 py-2 font-medium text-white hover:bg-sky-600">Add</button>
        </div>
      )}

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        {COLUMNS.map((c) => {
          const items = tasks.filter((t) => t.col === c.key);
          return (
            <div key={c.key} className="rounded-2xl border border-white/10 bg-[#0d1117] p-4">
              <h2 className={`mb-3 font-semibold ${c.color}`}>
                {c.label}{" "}
                <span className="rounded-full bg-white/10 px-2 text-xs text-white">{items.length}</span>
              </h2>
              <div className="space-y-3">
                {items.map((t) => (
                  <div key={t.id} className="rounded-xl border border-white/10 p-3">
                    <p className="font-medium">{t.title}</p>
                    <p className="text-xs text-gray-400">{t.meta}</p>
                    <select
                      value={t.col}
                      onChange={(e) => move(t.id, e.target.value as Col)}
                      className="mt-2 rounded bg-white/5 px-2 py-1 text-xs"
                    >
                      <option value="todo">To Do</option>
                      <option value="progress">In Progress</option>
                      <option value="done">Done</option>
                    </select>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}