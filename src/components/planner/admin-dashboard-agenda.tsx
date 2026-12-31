"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarClock, Check, Clock3 } from "lucide-react";
import { setAdminCalendarItemStatusAction } from "@/app/admin-calendar-actions";
import {
  adminCalendarKindLabel,
  formatAdminCalendarTime,
  type AdminCalendarItem,
} from "@/lib/planner/admin-calendar-shared";

const kindTone: Record<AdminCalendarItem["kind"], string> = {
  task: "bg-[color-mix(in_srgb,#0284c7_18%,var(--bg-card))] text-[var(--text-primary)]",
  work: "bg-[color-mix(in_srgb,#0f766e_18%,var(--bg-card))] text-[var(--text-primary)]",
  meeting: "bg-[color-mix(in_srgb,#7c3aed_18%,var(--bg-card))] text-[var(--text-primary)]",
};

export function AdminDashboardAgenda({
  today,
  items,
  missingTable,
}: {
  today: string;
  items: AdminCalendarItem[];
  missingTable: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const todayItems = items.filter((item) => item.work_date === today);
  const laterItems = items.filter((item) => item.work_date !== today);

  function markDone(id: string) {
    startTransition(async () => {
      const result = await setAdminCalendarItemStatusAction(id, "done");
      setMessage(result.message ?? null);
      if (result.status === "success") router.refresh();
    });
  }

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">Your day</p>
          <h2 className="text-base font-bold text-[var(--text-primary)]">Today and upcoming</h2>
        </div>
        <Link
          href="/admin/planner"
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-2.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
        >
          <CalendarClock className="size-3.5" />
          Open calendar
        </Link>
      </div>

      {missingTable ? (
        <p className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-100">
          Run the admin calendar SQL in Supabase to show dated reminders here.
        </p>
      ) : items.length === 0 ? (
        <div className="mt-3 flex items-center gap-3 rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-3">
          <Clock3 className="size-4 shrink-0 text-[var(--text-muted)]" />
          <div>
            <p className="text-sm font-semibold text-[var(--text-primary)]">Nothing scheduled</p>
            <p className="text-xs text-[var(--text-muted)]">Add a task, work item, or meeting from Calendar.</p>
          </div>
        </div>
      ) : (
        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          <AgendaList title="Today" empty="Nothing scheduled for today." items={todayItems} pending={pending} onDone={markDone} />
          <AgendaList title="Next" empty="No later items yet." items={laterItems} pending={pending} onDone={markDone} />
        </div>
      )}
      {message ? <p className="mt-3 text-xs text-[var(--text-muted)]">{message}</p> : null}
    </section>
  );
}

function AgendaList({
  title,
  empty,
  items,
  pending,
  onDone,
}: {
  title: string;
  empty: string;
  items: AdminCalendarItem[];
  pending: boolean;
  onDone: (id: string) => void;
}) {
  return (
    <div>
      <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">{title}</h3>
      {items.length === 0 ? (
        <p className="mt-2 text-sm text-[var(--text-muted)]">{empty}</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex items-start justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2.5"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${kindTone[item.kind]}`}>
                    {adminCalendarKindLabel(item.kind)}
                  </span>
                  <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                    {item.work_date} · {formatAdminCalendarTime(item.start_time)}
                  </span>
                </div>
                <p className="mt-1 truncate text-sm font-semibold text-[var(--text-primary)]">{item.title}</p>
              </div>
              <button
                type="button"
                disabled={pending}
                onClick={() => onDone(item.id)}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-2 text-[11px] font-semibold text-[var(--text-primary)]"
              >
                <Check className="size-3.5" />
                Done
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
