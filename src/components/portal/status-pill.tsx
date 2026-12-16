const TONES: Record<string, string> = {
  good: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
  warn: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  bad: "bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300",
  info: "bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300",
  muted: "bg-slate-100 text-slate-700 dark:bg-slate-500/15 dark:text-slate-300",
};

const WORD_TONE: Record<string, keyof typeof TONES> = {
  // severity / priority
  critical: "bad",
  urgent: "bad",
  high: "warn",
  medium: "info",
  normal: "info",
  low: "muted",
  // status
  done: "good",
  completed: "good",
  success: "good",
  healthy: "good",
  merged: "good",
  released: "good",
  production: "good",
  received: "good",
  approved: "good",
  active: "info",
  open: "info",
  in_progress: "info",
  in_review: "warn",
  testing: "warn",
  blocked: "bad",
  failed: "bad",
  down: "bad",
  overdue: "bad",
  rejected: "bad",
  rolled_back: "bad",
  degraded: "warn",
  pending: "warn",
  paused: "warn",
  cancelled: "muted",
  archived: "muted",
};

export function StatusPill({ value, tone }: { value: string; tone?: keyof typeof TONES }) {
  const resolved = tone ?? WORD_TONE[value] ?? "muted";
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold capitalize ${TONES[resolved]}`}
    >
      {value.replace(/_/g, " ")}
    </span>
  );
}

export function ProgressBar({ value }: { value: number }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"
    >
      <div className="h-full rounded-full bg-sky-600" style={{ width: `${pct}%` }} />
    </div>
  );
}
