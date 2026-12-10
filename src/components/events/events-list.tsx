import { CalendarDays, MapPin } from "lucide-react";
import { EmptyState } from "@/components/dashboard/empty-state";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { AUDIENCE_LABELS, type CompanyEvent } from "@/lib/events/types";

function formatWhen(iso: string) {
  return new Date(iso).toLocaleString("en-LK", {
    timeZone: "Asia/Colombo",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function EventsList({
  title,
  description,
  events,
  errorMessage,
}: {
  title: string;
  description: string;
  events: CompanyEvent[];
  errorMessage?: string | null;
}) {
  const now = Date.now();

  return (
    <div className="space-y-6 text-[var(--text-primary)]">
      <SectionHeading eyebrow="Calendar" title={title} description={description} />
      {errorMessage ? (
        <p
          role="alert"
          className="rounded-xl border border-[color-mix(in_srgb,var(--warning)_40%,var(--border))] bg-[color-mix(in_srgb,var(--warning)_12%,var(--bg-surface))] px-4 py-3 text-sm text-[var(--text-primary)]"
        >
          {errorMessage.includes("relation") || errorMessage.includes("does not exist")
            ? "Company events are not set up yet. Ask an admin to apply the latest database migration."
            : `Events could not be loaded: ${errorMessage}`}
        </p>
      ) : events.length === 0 ? (
        <EmptyState
          title="No upcoming events"
          description="When an admin publishes a company event, it will appear here with date and time."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {events.map((event) => {
            const start = new Date(event.starts_at).getTime();
            const isSoon = start - now < 24 * 60 * 60 * 1000 && start >= now;
            const isPast = start < now;
            return (
              <article key={event.id} className="gg-card overflow-hidden">
                <div className="aspect-[16/10] w-full bg-[var(--bg-elevated)]">
                  {event.image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={event.image_url}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-[var(--text-muted)]">
                      <CalendarDays className="size-8 opacity-50" aria-hidden />
                    </div>
                  )}
                </div>

                <div className="space-y-2.5 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold text-[var(--text-primary)]">
                      {event.title}
                    </h3>
                    {isSoon ? (
                      <span className="rounded-full bg-[color-mix(in_srgb,var(--warning)_18%,var(--bg-elevated))] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--warning)]">
                        Soon
                      </span>
                    ) : null}
                    {isPast ? (
                      <span className="rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                        Started
                      </span>
                    ) : null}
                  </div>

                  <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--accent)]">
                    <CalendarDays className="size-4 shrink-0" aria-hidden />
                    {formatWhen(event.starts_at)}
                  </p>

                  {event.description ? (
                    <p className="line-clamp-2 text-sm leading-5 text-[var(--text-muted)]">
                      {event.description}
                    </p>
                  ) : null}

                  <div className="flex flex-wrap gap-x-3 gap-y-1 border-t border-[var(--border)] pt-2.5 text-xs text-[var(--text-muted)]">
                    {event.location ? (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="size-3.5" aria-hidden />
                        {event.location}
                      </span>
                    ) : null}
                    <span>{AUDIENCE_LABELS[event.audience]}</span>
                    {event.ends_at ? <span>Ends {formatWhen(event.ends_at)}</span> : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
