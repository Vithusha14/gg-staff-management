import type { LucideIcon } from "lucide-react";

type MetricCardProps = {
  label: string;
  value: number | string;
  supportingText: string;
  icon: LucideIcon;
  tone?: "navy" | "blue" | "cyan" | "neutral";
};

const toneClasses = {
  navy: "bg-[#0b1830] text-sky-300",
  blue: "bg-blue-50 text-blue-700",
  cyan: "bg-sky-50 text-sky-700",
  neutral: "bg-slate-100 text-slate-700",
} as const;

export function MetricCard({
  label,
  value,
  supportingText,
  icon: Icon,
  tone = "blue",
}: MetricCardProps) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-600">{label}</p>
          <p className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
            {value}
          </p>
        </div>
        <span
          className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${toneClasses[tone]}`}
        >
          <Icon aria-hidden="true" className="size-5" />
        </span>
      </div>
      <p className="mt-3 text-xs leading-5 text-slate-500">{supportingText}</p>
    </article>
  );
}
