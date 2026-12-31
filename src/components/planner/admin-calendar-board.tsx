"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import {
  deleteAdminCalendarItemAction,
  saveAdminCalendarItemAction,
  setAdminCalendarItemStatusAction,
} from "@/app/admin-calendar-actions";
import {
  ADMIN_CALENDAR_SETUP_SQL,
  adminCalendarKindLabel,
  formatAdminCalendarTime,
  type AdminCalendarItem,
  type AdminCalendarKind,
} from "@/lib/planner/admin-calendar-shared";
import type { CalendarHoliday, HolidayKind } from "@/lib/planner/sri-lanka-holidays";

export type CalendarCompanyEvent = {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string | null;
};

const chipClass: Record<HolidayKind | "admin" | "meeting" | "work", string> = {
  public: "bg-[color-mix(in_srgb,#e11d48_16%,var(--bg-card))] text-[var(--text-primary)]",
  mercantile: "bg-[color-mix(in_srgb,#be123c_20%,var(--bg-card))] text-[var(--text-primary)]",
  poya: "bg-[color-mix(in_srgb,#7c3aed_16%,var(--bg-card))] text-[var(--text-primary)]",
  sunday: "bg-[color-mix(in_srgb,#64748b_18%,var(--bg-card))] text-[var(--text-primary)]",
  company: "bg-[color-mix(in_srgb,#0f766e_16%,var(--bg-card))] text-[var(--text-primary)]",
  admin: "bg-[color-mix(in_srgb,#0284c7_16%,var(--bg-card))] text-[var(--text-primary)]",
  work: "bg-[color-mix(in_srgb,#0369a1_18%,var(--bg-card))] text-[var(--text-primary)]",
  meeting: "bg-[color-mix(in_srgb,#7c3aed_14%,var(--bg-card))] text-[var(--text-primary)]",
};

const field =
  "h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]";
const labelCls = "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]";

type PanelMode =
  | { type: "idle" }
  | { type: "create"; date: string }
  | { type: "view"; item: AdminCalendarItem }
  | { type: "edit"; item: AdminCalendarItem };

function emptyForm(date: string) {
  return {
    kind: "task" as AdminCalendarKind,
    title: "",
    notes: "",
    work_date: date,
    start_time: "09:00",
  };
}

function formFromItem(item: AdminCalendarItem) {
  return {
    kind: item.kind,
    title: item.title,
    notes: item.notes ?? "",
    work_date: item.work_date,
    start_time: item.start_time ?? "",
  };
}

function SetupBanner({ detail }: { detail: string }) {
  const [copied, setCopied] = useState(false);

  async function copySql() {
    try {
      await navigator.clipboard.writeText(ADMIN_CALENDAR_SETUP_SQL);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
      <p className="font-semibold">Admin calendar table is not ready</p>
      <p className="mt-1 text-xs leading-5">
        Run the calendar SQL once in the Supabase SQL editor, then refresh this page.
      </p>
      <p className="mt-1 font-mono text-[10px] text-amber-800">{detail}</p>
      <button
        type="button"
        onClick={() => void copySql()}
        className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 text-xs font-semibold"
      >
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
        {copied ? "Copied" : "Copy calendar SQL"}
      </button>
    </div>
  );
}

export function AdminCalendarBoard({
  month,
  monthLabel,
  previousMonth,
  nextMonth,
  days,
  today,
  holidaysByDay,
  eventsByDay,
  items,
  missingTable,
  loadError,
}: {
  month: string;
  monthLabel: string;
  previousMonth: string;
  nextMonth: string;
  days: Array<number | null>;
  today: string;
  holidaysByDay: Record<string, CalendarHoliday[]>;
  eventsByDay: Record<string, CalendarCompanyEvent[]>;
  items: AdminCalendarItem[];
  missingTable: boolean;
  loadError: string | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [panel, setPanel] = useState<PanelMode>({ type: "idle" });
  const [form, setForm] = useState(emptyForm(today));
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const itemsByDay = useMemo(() => {
    const map = new Map<string, AdminCalendarItem[]>();
    for (const item of items) {
      map.set(item.work_date, [...(map.get(item.work_date) ?? []), item]);
    }
    return map;
  }, [items]);

  function openCreate(date: string) {
    setForm(emptyForm(date));
    setPanel({ type: "create", date });
    setNotice(null);
  }

  function openView(item: AdminCalendarItem) {
    setPanel({ type: "view", item });
    setNotice(null);
  }

  function openEdit(item: AdminCalendarItem) {
    setForm(formFromItem(item));
    setPanel({ type: "edit", item });
    setNotice(null);
  }

  function run(action: () => Promise<{ status?: string; message?: string }>, onSuccess?: () => void) {
    startTransition(async () => {
      const result = await action();
      setNotice({
        ok: result.status === "success",
        text: result.message ?? "Something went wrong.",
      });
      if (result.status === "success") {
        onSuccess?.();
        router.refresh();
      }
    });
  }

  function saveItem() {
    const data = new FormData();
    if (panel.type === "edit") data.set("id", panel.item.id);
    data.set("kind", form.kind);
    data.set("title", form.title);
    data.set("notes", form.notes);
    data.set("work_date", form.work_date);
    data.set("start_time", form.start_time);
    run(
      () => saveAdminCalendarItemAction({}, data),
      () => setPanel({ type: "idle" }),
    );
  }

  const selectedItem = panel.type === "view" || panel.type === "edit" ? panel.item : null;
  const showForm = panel.type === "create" || panel.type === "edit";

  return (
    <div className="space-y-4">
      {missingTable && loadError ? <SetupBanner detail={loadError} /> : null}
      {loadError && !missingTable ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          Admin calendar items could not be loaded.
        </p>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] shadow-sm">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] p-4 sm:px-5">
            <Link
              href={`/admin/planner?month=${previousMonth}`}
              aria-label="Previous month"
              className="rounded-lg border border-[var(--border)] p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
            >
              <ChevronLeft aria-hidden="true" className="size-4" />
            </Link>
            <div className="text-center">
              <h3 className="text-lg font-bold text-[var(--text-primary)]">{monthLabel}</h3>
              <p className="text-xs text-[var(--text-muted)]">Your tasks, work, and meetings</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => openCreate(today.startsWith(month) ? today : `${month}-01`)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
              >
                <Plus className="size-3.5" />
                Add
              </button>
              <Link
                href={`/admin/planner?month=${nextMonth}`}
                aria-label="Next month"
                className="rounded-lg border border-[var(--border)] p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
              >
                <ChevronRight aria-hidden="true" className="size-4" />
              </Link>
            </div>
          </header>
          <div className="grid grid-cols-7 border-b border-[var(--border)] bg-[var(--bg-elevated)]">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
              <div
                key={day}
                className={`px-1 py-2 text-center text-[10px] font-bold uppercase tracking-wide sm:px-3 sm:text-xs ${day === "Sun" ? "text-rose-700" : "text-[var(--text-muted)]"}`}
              >
                {day}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {days.map((day, index) => {
              const key = day ? `${month}-${String(day).padStart(2, "0")}` : "";
              const dayItems = key ? itemsByDay.get(key) ?? [] : [];
              const dayHolidays = key ? holidaysByDay[key] ?? [] : [];
              const dayEvents = key ? eventsByDay[key] ?? [] : [];
              const isSunday = dayHolidays.some((item) => item.kind === "sunday");
              const isToday = key === today;
              const hiddenCount = Math.max(0, dayItems.length - 3);
              return (
                <div
                  key={`${key || "blank"}-${index}`}
                  className={`min-h-28 border-b border-r border-[var(--border)] p-1 sm:min-h-36 sm:p-2 ${
                    !day
                      ? "bg-[var(--bg-elevated)]"
                      : isSunday
                        ? "bg-[color-mix(in_srgb,#e11d48_7%,var(--bg-card))]"
                        : "bg-[var(--bg-card)]"
                  } ${isToday ? "ring-2 ring-inset ring-[var(--accent)]" : ""}`}
                >
                  {day ? (
                    <button
                      type="button"
                      onClick={() => openCreate(key)}
                      className={`flex w-full items-center justify-between text-left text-xs font-bold ${isToday ? "text-[var(--accent)]" : isSunday ? "text-rose-700" : "text-[var(--text-muted)]"}`}
                    >
                      <span>{day}</span>
                      <Plus className="size-3 opacity-50" aria-hidden="true" />
                    </button>
                  ) : null}
                  <ul className="mt-1 space-y-1">
                    {dayHolidays.map((item) => (
                      <li
                        key={`${item.date}-${item.name}`}
                        title={item.note ? `${item.name} · ${item.note}` : item.name}
                        className={`rounded-md px-1.5 py-1 text-[10px] leading-4 sm:text-xs ${chipClass[item.kind]}`}
                      >
                        <span className="font-bold">{item.kind === "sunday" ? "Sunday" : "Holiday"}</span>
                        <span className="hidden sm:inline"> · {item.name}</span>
                      </li>
                    ))}
                    {dayEvents.map((event) => (
                      <li
                        key={event.id}
                        title={event.title}
                        className={`rounded-md px-1.5 py-1 text-[10px] leading-4 sm:text-xs ${chipClass.company}`}
                      >
                        <span className="font-bold">Event</span>
                        <span className="hidden sm:inline"> · {event.title}</span>
                      </li>
                    ))}
                    {dayItems.slice(0, 3).map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => openView(item)}
                          title={`${item.title} · ${formatAdminCalendarTime(item.start_time)}`}
                          className={`w-full rounded-md px-1.5 py-1 text-left text-[10px] leading-4 sm:text-xs ${chipClass[item.kind === "task" ? "admin" : item.kind]} ${item.status === "done" ? "opacity-60 line-through" : ""}`}
                        >
                          <span className="font-bold">{adminCalendarKindLabel(item.kind)}</span>
                          <span className="hidden sm:inline"> · {item.title}</span>
                        </button>
                      </li>
                    ))}
                    {hiddenCount > 0 ? (
                      <li className="text-[10px] text-[var(--text-muted)]">+{hiddenCount} more</li>
                    ) : null}
                  </ul>
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-4 border-t border-[var(--border)] px-4 py-3 text-xs text-[var(--text-secondary)]">
            <span className="inline-flex items-center gap-2"><span className="size-2 rounded-full bg-rose-600" /> Public / mercantile</span>
            <span className="inline-flex items-center gap-2"><span className="size-2 rounded-full bg-violet-600" /> Poya</span>
            <span className="inline-flex items-center gap-2"><span className="size-2 rounded-full bg-slate-500" /> Sunday holiday</span>
            <span className="inline-flex items-center gap-2"><span className="size-2 rounded-full bg-teal-700" /> Company event</span>
            <span className="inline-flex items-center gap-2"><span className="size-2 rounded-full bg-sky-500" /> Admin task</span>
            <span className="inline-flex items-center gap-2"><span className="size-2 rounded-full bg-sky-800" /> Admin work</span>
            <span className="inline-flex items-center gap-2"><span className="size-2 rounded-full bg-violet-500" /> Meeting</span>
          </div>
        </section>

        <aside className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">Admin schedule</p>
              <h3 className="mt-1 text-base font-bold text-[var(--text-primary)]">
                {panel.type === "create"
                  ? "Add item"
                  : panel.type === "edit"
                    ? "Edit item"
                    : panel.type === "view"
                      ? "Item details"
                      : "Select a day"}
              </h3>
            </div>
            {panel.type !== "idle" ? (
              <button
                type="button"
                aria-label="Close panel"
                onClick={() => setPanel({ type: "idle" })}
                className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]"
              >
                <X className="size-4" />
              </button>
            ) : null}
          </div>

          {notice ? (
            <p
              role="status"
              className={`mt-3 rounded-lg px-3 py-2 text-xs ${notice.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"}`}
            >
              {notice.text}
            </p>
          ) : null}

          {panel.type === "idle" ? (
            <p className="mt-4 text-sm leading-6 text-[var(--text-muted)]">
              Click a date to add a task, work item, or meeting. Click an item to edit notes, mark done, or remove it. A reminder fires on that date and time.
            </p>
          ) : null}

          {panel.type === "view" && selectedItem ? (
            <div className="mt-4 space-y-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  {adminCalendarKindLabel(selectedItem.kind)}
                </p>
                <p className="mt-1 text-lg font-bold text-[var(--text-primary)]">{selectedItem.title}</p>
                <p className="mt-1 text-sm text-[var(--text-secondary)]">
                  {selectedItem.work_date} · {formatAdminCalendarTime(selectedItem.start_time)}
                </p>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Reminder: {selectedItem.work_date} {formatAdminCalendarTime(selectedItem.start_time) === "All day" ? "09:00 AM" : formatAdminCalendarTime(selectedItem.start_time)} · Asia/Colombo
                </p>
              </div>
              <div>
                <p className={labelCls}>Notes</p>
                <p className="min-h-20 whitespace-pre-wrap rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]">
                  {selectedItem.notes?.trim() || "No notes yet."}
                </p>
              </div>
              <p className="text-xs font-semibold text-[var(--text-secondary)]">
                Status: {selectedItem.status === "done" ? "Done" : "Open"}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => openEdit(selectedItem)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 text-xs font-semibold"
                >
                  <Pencil className="size-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    run(
                      () =>
                        setAdminCalendarItemStatusAction(
                          selectedItem.id,
                          selectedItem.status === "done" ? "open" : "done",
                        ),
                      () => setPanel({ type: "idle" }),
                    )
                  }
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white"
                >
                  <Check className="size-3.5" />
                  {selectedItem.status === "done" ? "Reopen" : "Done"}
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    run(() => deleteAdminCalendarItemAction(selectedItem.id), () => setPanel({ type: "idle" }))
                  }
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-200 px-3 text-xs font-semibold text-rose-700"
                >
                  <Trash2 className="size-3.5" />
                  Remove
                </button>
              </div>
            </div>
          ) : null}

          {showForm ? (
            <form
              className="mt-4 space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                saveItem();
              }}
            >
              <div>
                <label className={labelCls} htmlFor="admin-cal-kind">Type</label>
                <select
                  id="admin-cal-kind"
                  className={field}
                  value={form.kind}
                  onChange={(event) => setForm((current) => ({ ...current, kind: event.target.value as AdminCalendarKind }))}
                >
                  <option value="task">Task</option>
                  <option value="work">Work</option>
                  <option value="meeting">Meeting</option>
                </select>
              </div>
              <div>
                <label className={labelCls} htmlFor="admin-cal-title">Title</label>
                <input
                  id="admin-cal-title"
                  className={field}
                  value={form.title}
                  onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))}
                  required
                  maxLength={160}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls} htmlFor="admin-cal-date">Date</label>
                  <input
                    id="admin-cal-date"
                    type="date"
                    className={field}
                    value={form.work_date}
                    onChange={(event) => setForm((current) => ({ ...current, work_date: event.target.value }))}
                    required
                  />
                </div>
                <div>
                  <label className={labelCls} htmlFor="admin-cal-time">Time</label>
                  <input
                    id="admin-cal-time"
                    type="time"
                    className={field}
                    value={form.start_time}
                    onChange={(event) => setForm((current) => ({ ...current, start_time: event.target.value }))}
                  />
                </div>
              </div>
              <div>
                <label className={labelCls} htmlFor="admin-cal-notes">Notes</label>
                <textarea
                  id="admin-cal-notes"
                  className="min-h-28 w-full rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                  value={form.notes}
                  onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))}
                  maxLength={4000}
                />
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                Reminder uses this date. If time is empty, the reminder is 9:00 AM Asia/Colombo.
              </p>
              <button
                type="submit"
                disabled={pending}
                className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-[var(--accent)] text-sm font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
              >
                {pending ? "Saving..." : panel.type === "edit" ? "Save changes" : "Add to calendar"}
              </button>
            </form>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
