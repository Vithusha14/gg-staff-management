import Link from "next/link";
import { Bell, ChevronLeft, ChevronRight } from "lucide-react";
import { EmptyState } from "@/components/dashboard/empty-state";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { NotificationReadButton } from "@/components/notifications/notification-read-button";
import { getNotifications } from "@/lib/notifications/server";

export async function NotificationCenter({
  userId,
  basePath,
  page,
}: {
  userId: string;
  basePath: string;
  page: number;
}) {
  const pageSize = 25;
  const result = await getNotifications(userId, page, pageSize);
  const count = result.ok ? result.count : 0;
  const pageCount = Math.max(1, Math.ceil(count / pageSize));

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Your updates"
        title="Notifications"
        description="Review updates addressed to your account."
        action={
          result.ok ? (
            <span className="rounded-full bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-800">
              {result.unread} unread
            </span>
          ) : undefined
        }
      />
      {!result.ok ? (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          Notifications could not be loaded. Refresh the page or contact an
          administrator if this continues.
        </p>
      ) : result.notifications.length === 0 ? (
        <EmptyState
          title="You're all caught up"
          description="Notifications addressed to you will appear here."
        />
      ) : (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="divide-y divide-slate-100">
            {result.notifications.map((notification) => (
              <article
                key={notification.id}
                className={`flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:justify-between ${
                  notification.read_at ? "" : "bg-sky-50/50"
                }`}
              >
                <div className="flex min-w-0 gap-3">
                  <span
                    className={`mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl ${
                      notification.read_at
                        ? "bg-slate-100 text-slate-500"
                        : "bg-sky-100 text-sky-800"
                    }`}
                  >
                    <Bell aria-hidden="true" className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-bold text-slate-900">
                        {notification.title}
                      </h2>
                      {!notification.read_at ? (
                        <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-sky-800">
                          New
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-600">
                      {notification.body}
                    </p>
                    <p className="mt-2 text-xs capitalize text-slate-400">
                      {notification.notification_type.replace(/_/g, " ")} ·{" "}
                      {new Date(notification.created_at).toLocaleString("en-LK", {
                        timeZone: "Asia/Colombo",
                      })}
                    </p>
                  </div>
                </div>
                {!notification.read_at ? (
                  <NotificationReadButton id={notification.id} />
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
                href={`${basePath}${page > 2 ? `?page=${page - 1}` : ""}`}
                aria-disabled={page <= 1}
                className={`flex size-9 items-center justify-center rounded-lg border border-slate-200 ${
                  page <= 1
                    ? "pointer-events-none opacity-40"
                    : "hover:bg-slate-50"
                }`}
              >
                <ChevronLeft aria-hidden="true" className="size-4" />
                <span className="sr-only">Previous page</span>
              </Link>
              <Link
                href={`${basePath}?page=${Math.min(pageCount, page + 1)}`}
                aria-disabled={page >= pageCount}
                className={`flex size-9 items-center justify-center rounded-lg border border-slate-200 ${
                  page >= pageCount
                    ? "pointer-events-none opacity-40"
                    : "hover:bg-slate-50"
                }`}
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
