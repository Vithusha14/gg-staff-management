import Link from "next/link";
import { Bell, CalendarDays, ChevronLeft, ChevronRight, Phone } from "lucide-react";
import { EmptyState } from "@/components/dashboard/empty-state";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { NotificationClearButton } from "@/components/notifications/notification-clear-button";
import { NotificationOpenLink } from "@/components/notifications/notification-open-link";
import { NotificationReadButton } from "@/components/notifications/notification-read-button";
import type { AppRole } from "@/lib/auth/types";
import { getNotificationHref, isTaskMention, notificationTitle, notificationTypeLabel } from "@/lib/notifications/links";
import { getNotifications } from "@/lib/notifications/server";
import { resolveTaskTargetsForUser } from "@/lib/notifications/task-target";
import { loadLatestPasswordRequestIds } from "@/lib/password-requests/server";
import { getNotificationReminders } from "@/lib/reminders/upcoming";

function formatColombo(iso: string) {
  return new Date(iso).toLocaleString("en-LK", { timeZone: "Asia/Colombo" });
}

export async function NotificationCenter({
  userId,
  role,
  basePath,
  page,
}: {
  userId: string;
  role: AppRole;
  basePath: string;
  page: number;
}) {
  const pageSize = 25;
  const [result, reminders] = await Promise.all([
    getNotifications(userId, page, pageSize),
    getNotificationReminders({ userId, role }),
  ]);
  const count = result.ok ? result.count : 0;
  const pageCount = Math.max(1, Math.ceil(count / pageSize));
  const passwordEmployeeIds = result.ok
    ? result.notifications
        .filter((notification) => notification.notification_type === "password_change_request")
        .map((notification) => notification.created_by)
        .filter((id): id is string => Boolean(id))
    : [];
  const requestIdsByEmployee =
    role === "admin" ? await loadLatestPasswordRequestIds(passwordEmployeeIds) : new Map<string, string>();
  const taskTargets = result.ok ? await resolveTaskTargetsForUser(userId, result.notifications) : new Map<string, string>();
  const eventsPath =
    role === "admin" ? "/admin/events" : role === "hr_manager" ? "/hr/events" : "/staff/events";
  const followupsPath =
    role === "staff"
      ? "/staff/reminders"
      : role === "admin"
        ? "/admin/leads/follow-ups"
        : "/hr/events";

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Your updates"
        title="Notifications"
        description="Inbox plus upcoming lead calls and company events. Due reminders and new notifications pop up at the bottom with a sound, including when you are on another page."
        action={
          result.ok ? (
            <div className="flex flex-wrap items-center gap-3">
              <span className="rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-bold text-[var(--text-primary)]">
                {result.unread} unread
              </span>
              <NotificationClearButton disabled={result.notifications.length === 0 && result.count === 0} />
            </div>
          ) : undefined
        }
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
              <Phone className="size-4 text-emerald-700" aria-hidden />
              Upcoming lead calls
            </h2>
            <Link href={followupsPath} className="text-xs font-semibold text-sky-700 hover:underline">
              View all
            </Link>
          </div>
          {reminders.leadCalls.length === 0 ? (
            <p className="mt-3 text-sm text-[var(--text-secondary)]">No upcoming follow-up calls scheduled.</p>
          ) : (
            <ul className="mt-3 divide-y divide-[var(--border)]">
              {reminders.leadCalls.slice(0, 6).map((call) => (
                <li key={call.id} className="py-3">
                  <p className="text-sm font-semibold text-[var(--text-primary)]">{call.studentName}</p>
                  <p className="mt-0.5 text-xs font-semibold text-emerald-800">
                    {formatColombo(call.nextFollowupAt)}
                  </p>
                  <p className="mt-1 text-xs capitalize text-[var(--text-secondary)]">
                    {call.interactionType.replace(/_/g, " ")}
                    {call.notes ? ` · ${call.notes.slice(0, 80)}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
              <CalendarDays className="size-4 text-sky-700" aria-hidden />
              Upcoming events
            </h2>
            <Link href={eventsPath} className="text-xs font-semibold text-sky-700 hover:underline">
              View all
            </Link>
          </div>
          {reminders.events.length === 0 ? (
            <p className="mt-3 text-sm text-[var(--text-secondary)]">
              No upcoming company events. Admin publishes these from Company Events.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-[var(--border)]">
              {reminders.events.slice(0, 6).map((event) => (
                <li key={event.id} className="py-3">
                  <p className="text-sm font-semibold text-[var(--text-primary)]">{event.title}</p>
                  <p className="mt-0.5 text-xs font-semibold text-sky-800">
                    {formatColombo(event.starts_at)}
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    {[event.location, event.description?.slice(0, 80)].filter(Boolean).join(" · ") ||
                      "Company event"}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {!result.ok ? (
        <p
          role="alert"
          className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-900"
        >
          Notifications could not be loaded. Refresh the page or contact an administrator if this continues.
        </p>
      ) : result.notifications.length === 0 ? (
        <EmptyState
          title="You're all caught up"
          description="Alerts for due follow-ups and company events will appear here when they fire."
        />
      ) : (
        <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] shadow-sm">
          <div className="border-b border-[var(--border)] px-5 py-3">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">Alert inbox</h2>
          </div>
          <div className="divide-y divide-[var(--border)]">
            {result.notifications.map((notification) => {
              const action = getNotificationHref(
                notification,
                role,
                requestIdsByEmployee,
                taskTargets.get(notification.id),
              );
              const mention = isTaskMention(notification.notification_type);
              return (
              <article
                key={notification.id}
                className={`flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:justify-between ${
                  mention
                    ? notification.read_at
                      ? "border-l-4 border-l-[var(--success)] bg-[color-mix(in_srgb,var(--success)_10%,var(--bg-elevated))]"
                      : "border-l-4 border-l-[var(--success)] bg-[color-mix(in_srgb,var(--success)_16%,var(--bg-card))]"
                    : notification.read_at
                      ? "bg-[var(--bg-elevated)]"
                      : "border-l-4 border-l-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_16%,var(--bg-card))]"
                }`}
              >
                <div className="flex min-w-0 gap-3">
                  <span
                    className={`mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl border ${
                      mention
                        ? notification.read_at
                          ? "border-[var(--success)] bg-[color-mix(in_srgb,var(--success)_14%,var(--bg-card))] text-[var(--success)]"
                          : "border-[var(--success)] bg-[var(--success)] text-white"
                        : notification.read_at
                          ? "border-[var(--border)] bg-[var(--bg-card)] text-[var(--text-secondary)]"
                          : "border-[var(--accent)] bg-[var(--accent)] text-white"
                    }`}
                  >
                    <Bell aria-hidden="true" className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className={`text-sm text-[var(--text-primary)] ${notification.read_at ? "font-semibold" : "font-bold"}`}>
                        {action ? (
                          <NotificationOpenLink
                            href={action.href}
                            id={notification.id}
                            unread={!notification.read_at}
                            className="hover:underline"
                          >
                            {notificationTitle(notification)}
                          </NotificationOpenLink>
                        ) : (
                          notificationTitle(notification)
                        )}
                      </h2>
                      {!notification.read_at ? (
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white ${mention ? "bg-[var(--success)]" : "bg-[var(--accent)]"}`}>
                          New
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-[var(--text-secondary)]">
                      {notification.body}
                    </p>
                    <p className="mt-2 text-xs capitalize text-[var(--text-secondary)]">
                      {notificationTypeLabel(notification.notification_type)} ·{" "}
                      {formatColombo(notification.created_at)}
                    </p>
                    {action ? (
                      <NotificationOpenLink
                        href={action.href}
                        id={notification.id}
                        unread={!notification.read_at}
                        className="mt-3 inline-flex h-9 items-center rounded-lg bg-sky-800 px-3 text-xs font-bold text-white hover:bg-sky-900"
                      >
                        {action.label}
                      </NotificationOpenLink>
                    ) : null}
                  </div>
                </div>
                {!notification.read_at ? (
                  <NotificationReadButton id={notification.id} />
                ) : null}
              </article>
              );
            })}
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-[var(--border)] px-5 py-3">
            <div className="flex items-center gap-4">
              <p className="text-xs text-[var(--text-secondary)]">
                Page {Math.min(page, pageCount)} of {pageCount}
              </p>
              <NotificationClearButton />
            </div>
            <div className="flex gap-2">
              <Link
                href={`${basePath}${page > 2 ? `?page=${page - 1}` : ""}`}
                aria-disabled={page <= 1}
                className={`flex size-9 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--text-primary)] ${
                  page <= 1 ? "pointer-events-none opacity-40" : "hover:bg-[var(--bg-elevated)]"
                }`}
              >
                <ChevronLeft aria-hidden="true" className="size-4" />
                <span className="sr-only">Previous page</span>
              </Link>
              <Link
                href={`${basePath}?page=${Math.min(pageCount, page + 1)}`}
                aria-disabled={page >= pageCount}
                className={`flex size-9 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--text-primary)] ${
                  page >= pageCount ? "pointer-events-none opacity-40" : "hover:bg-[var(--bg-elevated)]"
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
