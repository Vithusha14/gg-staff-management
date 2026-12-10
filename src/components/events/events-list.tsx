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
    <div className="space-y-6">
      <SectionHeading eyebrow="Calendar" title={title} description={description} />
      {errorMessage ? (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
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
        <div className="space-y-3">
          {events.map((event) => {
            const start = new Date(event.starts_at).getTime();
            const isSoon = start - now < 24 * 60 * 60 * 1000 && start >= now;
            const isPast = start < now;
            return (
              <article
                key={event.id}
                className={`rounded-2xl border bg-white p-5 shadow-sm ${
                  isSoon ? "border-amber-300 ring-1 ring-amber-100" : "border-slate-200"
                }`}
              >
                {event.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={event.image_url}
                    alt=""
                    className="mb-3 h-36 w-full rounded-xl object-cover"
                  />
                ) : null}
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-slate-900">{event.title}</h3>
                      {isSoon ? (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-800">
                          Soon
                        </span>
                      ) : null}
                      {isPast ? (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                          Started
                        </span>
                      ) : null}
                    </div>
                    {event.description ? (
                      <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">
                        {event.description}
                      </p>
                    ) : null}
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-sky-800">
                    <CalendarDays className="size-4 shrink-0" aria-hidden />
                    {formatWhen(event.starts_at)}
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-500">
                  {event.location ? (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="size-3.5" aria-hidden />
                      {event.location}
                    </span>
                  ) : null}
                  <span>Audience: {AUDIENCE_LABELS[event.audience]}</span>
                  {event.ends_at ? <span>Ends: {formatWhen(event.ends_at)}</span> : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
