import Link from "next/link";
import { CalendarClock, ChevronLeft, ChevronRight } from "lucide-react";
import { EmptyState } from "@/components/dashboard/empty-state";
import { LeadWorkflowUnavailable } from "@/components/leads/lead-workflow-unavailable";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { getFollowupFeed, isLeadWorkflowReady } from "@/lib/leads/server";

export async function FollowupFeed({
  rolePrefix,
  searchParams,
}: {
  rolePrefix: "admin" | "hr" | "staff";
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const rawPage = Array.isArray(searchParams.page)
    ? searchParams.page[0]
    : searchParams.page;
  const parsedPage = Number.parseInt(rawPage ?? "", 10);
  const page = Number.isFinite(parsedPage) ? Math.max(1, parsedPage) : 1;
  if (!(await isLeadWorkflowReady())) {
    return <LeadWorkflowUnavailable />;
  }
  const result = await getFollowupFeed(page, 25);
  const leadBasePath = `/${rolePrefix}/leads`;
  const feedPath =
    rolePrefix === "admin" ? "/admin/leads/follow-ups" : `/${rolePrefix}/follow-ups`;
  const count = result.ok ? result.count : 0;
  const pageCount = Math.max(1, Math.ceil(count / 25));

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Lead activity"
        title={rolePrefix === "staff" ? "My follow-ups" : "Follow-up history"}
        description="Review recorded interactions, notes, outcomes, and the next contact dates entered by the team."
      />
      <p className="rounded-xl border border-sky-100 bg-sky-50 px-4 py-3 text-sm leading-6 text-sky-900">
        The existing schema stores follow-up history and an optional next date,
        but does not store a separate completion state. This view does not
        present historical dates as reliably open or overdue tasks.
      </p>
      {!result.ok ? (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          Follow-up history could not be loaded. Confirm your access and the
          required lead-workflow database migration.
        </p>
      ) : result.items.length === 0 ? (
        <EmptyState
          title="No follow-up records"
          description="Follow-up interactions will appear here after they are logged on a lead."
        />
      ) : (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="divide-y divide-slate-100">
            {result.items.map((item) => (
              <article
                key={item.id}
                className="grid gap-3 p-5 sm:grid-cols-[1fr_auto] sm:items-start"
              >
                <div>
                  <Link
                    href={`${leadBasePath}/${item.lead.id}`}
                    className="font-semibold text-sky-800 hover:text-sky-950"
                  >
                    {item.lead.student_name}
                  </Link>
                  <p className="mt-1 text-xs font-semibold capitalize text-slate-500">
                    {item.interaction_type} ·{" "}
                    {new Date(item.created_at).toLocaleString("en-LK", {
                      timeZone: "Asia/Colombo",
                    })}
                  </p>
                  <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-700">
                    {item.notes}
                  </p>
                  {item.outcome ? (
                    <p className="mt-2 text-sm text-slate-600">
                      <span className="font-semibold">Outcome:</span> {item.outcome}
                    </p>
                  ) : null}
                </div>
                {item.next_followup_at ? (
                  <p className="inline-flex items-center gap-2 rounded-xl bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-800">
                    <CalendarClock aria-hidden="true" className="size-4" />
                    Next:{" "}
                    {new Date(item.next_followup_at).toLocaleString("en-LK", {
                      timeZone: "Asia/Colombo",
                    })}
                  </p>
                ) : null}
              </article>
            ))}
          </div>
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3">
            <p className="text-xs text-slate-500">
              Page {Math.min(page, pageCount)} of {pageCount}
            </p>
            <div className="flex gap-2">
              <Link
                href={`${feedPath}${page > 2 ? `?page=${page - 1}` : ""}`}
                aria-disabled={page <= 1}
                className={`flex size-9 items-center justify-center rounded-lg border border-slate-200 ${page <= 1 ? "pointer-events-none opacity-40" : "hover:bg-slate-50"}`}
              >
                <ChevronLeft aria-hidden="true" className="size-4" />
                <span className="sr-only">Previous page</span>
              </Link>
              <Link
                href={`${feedPath}?page=${Math.min(pageCount, page + 1)}`}
                aria-disabled={page >= pageCount}
                className={`flex size-9 items-center justify-center rounded-lg border border-slate-200 ${page >= pageCount ? "pointer-events-none opacity-40" : "hover:bg-slate-50"}`}
              >
                <ChevronRight aria-hidden="true" className="size-4" />
                <span className="sr-only">Next page</span>
              </Link>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
