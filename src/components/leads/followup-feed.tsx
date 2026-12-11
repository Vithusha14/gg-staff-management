import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { EmptyState } from "@/components/dashboard/empty-state";
import { LeadWorkflowUnavailable } from "@/components/leads/lead-workflow-unavailable";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { FollowupCalendarDialog } from "@/components/leads/followup-calendar-dialog";
import { getFollowupFeed, isLeadWorkflowReady } from "@/lib/leads/server";

export async function FollowupFeed({
  rolePrefix,
  searchParams,
}: {
  rolePrefix: "admin" | "staff";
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
  const feedPath = rolePrefix === "admin"
    ? "/admin/leads/follow-ups"
    : "/staff/follow-ups";
  const viewParam = Array.isArray(searchParams.view)
    ? searchParams.view[0]
    : searchParams.view;
  const keepView =
    rolePrefix === "staff" && viewParam
      ? `view=${encodeURIComponent(viewParam)}`
      : "";
  const pageHref = (nextPage: number) => {
    const parts: string[] = [];
    if (keepView) parts.push(keepView);
    if (nextPage > 1) parts.push(`page=${nextPage}`);
    return parts.length ? `${feedPath}?${parts.join("&")}` : feedPath;
  };
  const count = result.ok ? result.count : 0;
  const pageCount = Math.max(1, Math.ceil(count / 25));
  const canEdit = rolePrefix === "admin";

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Lead activity"
        title={rolePrefix === "staff" ? "Follow-up records" : "Follow-up history"}
        description="Review recorded interactions, notes, outcomes, and the next contact dates entered by the team."
      />
      <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm leading-6 text-slate-800 shadow-sm">
        Follow-up history stores interactions and an optional next contact date.
        Dates here are for reference — open a lead to log a new follow-up.
        {canEdit
          ? " Click a date to open the calendar and edit the follow-up."
          : " Click a date to see it on the calendar."}
      </p>
      {!result.ok ? (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200"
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
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900/60">
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {result.items.map((item) => (
              <article
                key={item.id}
                className="grid gap-3 p-5 sm:grid-cols-[1fr_auto] sm:items-start"
              >
                <div>
                  <Link
                    href={`${leadBasePath}/${item.lead.id}`}
                    className="font-semibold text-sky-800 hover:text-sky-950 dark:text-sky-300 dark:hover:text-sky-200"
                  >
                    {item.lead.student_name}
                  </Link>
                  <p className="mt-1 text-xs font-semibold capitalize text-slate-500 dark:text-slate-400">
                    {item.interaction_type} ·{" "}
                    {new Date(item.created_at).toLocaleString("en-LK", {
                      timeZone: "Asia/Colombo",
                    })}
                  </p>
                  <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-700 dark:text-slate-200">
                    {item.notes}
                  </p>
                  {item.outcome ? (
                    <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                      <span className="font-semibold">Outcome:</span> {item.outcome}
                    </p>
                  ) : null}
                </div>
                {item.next_followup_at || canEdit ? (
                  <div>
                    <FollowupCalendarDialog
                      canEdit={canEdit}
                      followup={{
                        id: item.id,
                        leadName: item.lead.student_name,
                        type: item.interaction_type,
                        notes: item.notes,
                        outcome: item.outcome,
                        nextAt: item.next_followup_at,
                        createdAt: item.created_at,
                      }}
                    />
                  </div>
                ) : null}
              </article>
            ))}
          </div>
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Page {Math.min(page, pageCount)} of {pageCount}
            </p>
            <div className="flex gap-2">
              <Link
                href={pageHref(Math.max(1, page - 1))}
                aria-disabled={page <= 1}
                className={`flex size-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-200 ${page <= 1 ? "pointer-events-none opacity-40" : "hover:bg-slate-50 dark:hover:bg-slate-800"}`}
              >
                <ChevronLeft aria-hidden="true" className="size-4" />
                <span className="sr-only">Previous page</span>
              </Link>
              <Link
                href={pageHref(Math.min(pageCount, page + 1))}
                aria-disabled={page >= pageCount}
                className={`flex size-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-200 ${page >= pageCount ? "pointer-events-none opacity-40" : "hover:bg-slate-50 dark:hover:bg-slate-800"}`}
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