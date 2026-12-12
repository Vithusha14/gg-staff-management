"use client";

import { useRouter } from "next/navigation";
import { CalendarDays } from "lucide-react";

export function HrDateFilter({
  selected,
  today,
}: {
  selected: string;
  today: string;
}) {
  const router = useRouter();

  return (
    <div className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2">
      <CalendarDays className="h-4 w-4 text-[var(--accent)]" aria-hidden />
      <input
        type="date"
        name="date"
        value={selected}
        max={today}
        aria-label="Select date"
        className="bg-transparent text-sm font-medium text-[var(--text-primary)] [color-scheme:dark] focus:outline-none"
        onChange={(e) => {
          const value = e.target.value;
          if (!value) return;
          const href =
            value === today ? "/hr/dashboard" : `/hr/dashboard?date=${encodeURIComponent(value)}`;
          router.push(href);
        }}
      />
      {selected === today ? (
        <span className="rounded-md bg-[color-mix(in_srgb,var(--accent)_18%,transparent)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
          Today
        </span>
      ) : null}
    </div>
  );
}
