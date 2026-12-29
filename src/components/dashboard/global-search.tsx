"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import type { AppRole } from "@/lib/auth/types";

type SearchItem = { label: string; href: string; keywords?: string };

function itemsForRole(role: AppRole): SearchItem[] {
  if (role === "student") {
    return [
      { label: "Dashboard", href: "/student/dashboard", keywords: "home overview" },
      { label: "Course Finder", href: "/student/course-finder", keywords: "programme university" },
      { label: "My Applications", href: "/student/applications", keywords: "status offer" },
      { label: "My Documents", href: "/student/documents", keywords: "upload files" },
      { label: "GG Connect", href: "/workspace/team-chat", keywords: "communication message counsellor chat call" },
      { label: "Follow-ups", href: "/student/follow-ups", keywords: "appointment meeting" },
      { label: "Notifications", href: "/student/notifications", keywords: "alerts" },
      { label: "My Profile", href: "/student/profile", keywords: "settings password" },
    ];
  }
  if (role === "staff") {
    return [
      { label: "Dashboard", href: "/staff/dashboard", keywords: "home overview" },
      { label: "Communications Hub", href: "/staff/communications", keywords: "whatsapp email calls" },
      { label: "Email", href: "/staff/communications/email", keywords: "mail inbox gmail send" },
      { label: "GG Connect", href: "/workspace/team-chat", keywords: "team chat messages calls" },
      { label: "My Tasks", href: "/staff/task-board", keywords: "todo kanban" },
      { label: "End of Day Report", href: "/staff/end-of-day-report", keywords: "eod report" },
      { label: "My Follow-up", href: "/staff/follow-ups", keywords: "history" },
      { label: "My Leads", href: "/staff/leads", keywords: "students" },
      { label: "Lead Centre", href: "/staff/leads/centre", keywords: "pipeline call" },
      { label: "New Leads", href: "/staff/leads/new-portal", keywords: "student signup enrol portal" },
      { label: "Documents & E-sign", href: "/staff/documents", keywords: "checklist" },
      { label: "My Reminders", href: "/staff/reminders", keywords: "followup" },
      { label: "My Attendance", href: "/staff/dashboard?tab=history", keywords: "checkin" },
      { label: "My Leave", href: "/staff/leave", keywords: "holiday" },
      { label: "Company Events", href: "/staff/events", keywords: "calendar" },
      { label: "Notifications", href: "/staff/notifications", keywords: "alerts" },
      { label: "My Profile", href: "/staff/profile", keywords: "settings password" },
    ];
  }
  if (role === "hr_manager") {
    return [
      { label: "HR Dashboard", href: "/hr/dashboard" },
      { label: "Communications", href: "/hr/communications" },
      { label: "Email", href: "/hr/communications/email", keywords: "mail inbox gmail send" },
      { label: "GG Connect", href: "/workspace/team-chat", keywords: "team chat messages calls" },
      { label: "Staff", href: "/hr/staff" },
      { label: "Lead Centre", href: "/hr/leads/centre" },
      { label: "New Leads", href: "/hr/leads/new-portal", keywords: "student signup enrol portal" },
      { label: "Leave", href: "/hr/leave" },
      { label: "Attendance", href: "/hr/attendance" },
      { label: "Events", href: "/hr/events" },
      { label: "Notifications", href: "/hr/notifications" },
      { label: "Profile", href: "/hr/profile" },
    ];
  }
  return [
    { label: "Admin Dashboard", href: "/admin/dashboard" },
    { label: "Communications", href: "/admin/communications" },
    { label: "Email", href: "/admin/communications/email", keywords: "mail inbox gmail send" },
    { label: "GG Connect", href: "/workspace/team-chat", keywords: "team chat messages calls" },
    { label: "Staff Dashboard", href: "/admin/staff/dashboard" },
    { label: "Password Requests", href: "/admin/staff/password-requests", keywords: "password reset employee login" },
    { label: "Lead Centre", href: "/admin/leads/centre" },
    { label: "New Leads", href: "/admin/leads/new-portal", keywords: "student signup enrol portal" },
    { label: "Universities", href: "/admin/universities", keywords: "masters courses" },
    { label: "Courses", href: "/admin/courses" },
    { label: "Student Applications", href: "/admin/student-applications" },
    { label: "Finance Overview", href: "/admin/finance", keywords: "commission payroll revenue" },
    { label: "Events", href: "/admin/events" },
    { label: "Notifications", href: "/admin/notifications" },
  ];
}

export function GlobalSearch({ role }: { role: AppRole }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const items = useMemo(() => itemsForRole(role), [role]);
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return items;
    return items.filter(
      (i) =>
        i.label.toLowerCase().includes(needle) ||
        i.keywords?.toLowerCase().includes(needle) ||
        i.href.toLowerCase().includes(needle),
    );
  }, [items, q]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
      }
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function go(href: string) {
    setOpen(false);
    setQ("");
    router.push(href);
  }

  return (
    <>
      <label className="relative block w-full">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[var(--text-muted)]" />
        <input
          readOnly
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          placeholder="Search leads, tasks, or anything... (Ctrl + K)"
          className="h-10 w-full cursor-pointer rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] pl-10 pr-4 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
        />
      </label>

      {open ? (
        <div className="fixed inset-0 z-[70] flex items-start justify-center bg-slate-900/40 p-4 pt-[12vh]">
          <button type="button" className="absolute inset-0 cursor-default" aria-label="Close search" onClick={() => setOpen(false)} />
          <div className="relative z-10 w-full max-w-lg overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] shadow-2xl">
            <div className="flex items-center gap-2 border-b border-[var(--border)] px-3">
              <Search className="size-4 text-[var(--text-muted)]" />
              <input
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Type to search pages…"
                className="h-12 flex-1 bg-transparent text-sm text-[var(--text-primary)] outline-none"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && filtered[0]) go(filtered[0].href);
                }}
              />
            </div>
            <ul className="max-h-80 overflow-y-auto p-2">
              {filtered.length === 0 ? (
                <li className="px-3 py-6 text-center text-sm text-[var(--text-muted)]">No matches</li>
              ) : (
                filtered.map((item) => (
                  <li key={item.href}>
                    <button
                      type="button"
                      onClick={() => go(item.href)}
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                    >
                      <span>{item.label}</span>
                      <span className="text-[10px] text-[var(--text-muted)]">{item.href}</span>
                    </button>
                  </li>
                ))
              )}
            </ul>
          </div>
        </div>
      ) : null}
    </>
  );
}
