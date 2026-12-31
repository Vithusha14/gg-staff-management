type ChartRow = {
  label: string;
  value: number;
  color?: string;
};

const BAR_COLORS = ["#0ea5e9", "#6366f1", "#14b8a6", "#f59e0b", "#f43f5e", "#8b5cf6", "#22c55e"];

export function BarChartCard({
  title,
  description,
  rows,
  empty,
}: {
  title: string;
  description: string;
  rows: ChartRow[];
  empty: string;
}) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  const total = rows.reduce((sum, row) => sum + row.value, 0);

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[var(--text-primary)]">{title}</h3>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">{description}</p>
        </div>
        <p className="text-base font-bold tabular-nums text-[var(--text-primary)]">{total}</p>
      </div>
      {total === 0 ? (
        <p className="mt-3 text-sm text-[var(--text-muted)]">{empty}</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {rows.map((row, index) => (
            <li key={row.label}>
              <div className="mb-1 flex items-center justify-between gap-3 text-xs">
                <span className="truncate font-medium text-[var(--text-secondary)]">{row.label}</span>
                <span className="font-bold tabular-nums text-[var(--text-primary)]">{row.value}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.max(row.value === 0 ? 0 : 6, (row.value / max) * 100)}%`,
                    background: row.color ?? BAR_COLORS[index % BAR_COLORS.length],
                  }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function DonutChartCard({
  title,
  description,
  rows,
  empty,
}: {
  title: string;
  description: string;
  rows: ChartRow[];
  empty: string;
}) {
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm">
      <h3 className="text-sm font-bold text-[var(--text-primary)]">{title}</h3>
      <p className="mt-0.5 text-xs text-[var(--text-muted)]">{description}</p>
      {total === 0 ? (
        <p className="mt-3 text-sm text-[var(--text-muted)]">{empty}</p>
      ) : (
        <div className="mt-3 flex flex-col items-center gap-3 sm:flex-row">
          <svg viewBox="0 0 120 120" className="size-28 shrink-0" role="img" aria-label={title}>
            <circle cx="60" cy="60" r={radius} fill="none" stroke="var(--bg-elevated)" strokeWidth="14" />
            {rows.map((row, index) => {
              const length = (row.value / total) * circumference;
              const circle = (
                <circle
                  key={row.label}
                  cx="60"
                  cy="60"
                  r={radius}
                  fill="none"
                  stroke={row.color ?? BAR_COLORS[index % BAR_COLORS.length]}
                  strokeWidth="14"
                  strokeDasharray={`${length} ${circumference - length}`}
                  strokeDashoffset={-offset}
                  transform="rotate(-90 60 60)"
                />
              );
              offset += length;
              return circle;
            })}
            <text
              x="60"
              y="56"
              textAnchor="middle"
              className="fill-[var(--text-primary)]"
              fontSize="18"
              fontWeight="700"
            >
              {total}
            </text>
            <text
              x="60"
              y="72"
              textAnchor="middle"
              className="fill-[var(--text-muted)]"
              fontSize="9"
            >
              total
            </text>
          </svg>
          <ul className="w-full space-y-2">
            {rows.map((row, index) => (
              <li key={row.label} className="flex items-center justify-between gap-3 text-xs">
                <span className="inline-flex items-center gap-2 text-[var(--text-secondary)]">
                  <span
                    className="size-2.5 rounded-full"
                    style={{ background: row.color ?? BAR_COLORS[index % BAR_COLORS.length] }}
                  />
                  {row.label}
                </span>
                <span className="font-bold tabular-nums text-[var(--text-primary)]">
                  {row.value}
                  <span className="ml-1 font-medium text-[var(--text-muted)]">
                    {`${Math.round((row.value / total) * 100)}%`}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export function SplitMeterCard({
  title,
  description,
  leftLabel,
  leftValue,
  rightLabel,
  rightValue,
}: {
  title: string;
  description: string;
  leftLabel: string;
  leftValue: number;
  rightLabel: string;
  rightValue: number;
}) {
  const total = Math.max(1, leftValue + rightValue);
  const leftPct = Math.round((leftValue / total) * 100);

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm">
      <h3 className="text-sm font-bold text-[var(--text-primary)]">{title}</h3>
      <p className="mt-0.5 text-xs text-[var(--text-muted)]">{description}</p>
      <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
        <div className="h-full bg-emerald-500" style={{ width: `${leftValue + rightValue === 0 ? 0 : leftPct}%` }} />
        <div className="h-full bg-amber-500" style={{ width: `${leftValue + rightValue === 0 ? 0 : 100 - leftPct}%` }} />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-[var(--bg-elevated)] px-3 py-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">{leftLabel}</p>
          <p className="mt-0.5 text-lg font-bold tabular-nums text-[var(--text-primary)]">{leftValue}</p>
        </div>
        <div className="rounded-xl bg-[var(--bg-elevated)] px-3 py-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">{rightLabel}</p>
          <p className="mt-0.5 text-lg font-bold tabular-nums text-[var(--text-primary)]">{rightValue}</p>
        </div>
      </div>
    </section>
  );
}
