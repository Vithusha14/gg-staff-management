"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Heart, MapPin, RefreshCw, Sparkles } from "lucide-react";
import {
  listLeadStudentInterestsAction,
  type ProgrammeShortlistItem,
} from "@/app/course-finder-actions";
import { createClient } from "@/lib/supabase/client";
import type { LeadFollowup } from "@/lib/leads/types";

function fmt(iso: string) {
  try {
    return new Date(iso).toLocaleString("en-LK", {
      timeZone: "Asia/Colombo",
      dateStyle: "medium",
      timeStyle: "short",
    });
  } catch {
    return iso;
  }
}

function isInterestOutcome(outcome: string | null) {
  return Boolean(
    outcome &&
      (outcome.startsWith("student_") ||
        outcome === "course_interest" ||
        outcome === "course_shortlist"),
  );
}

function outcomeLabel(outcome: string | null) {
  switch (outcome) {
    case "student_favourite_added":
      return "Liked / favourited";
    case "student_favourite_removed":
      return "Favourite removed";
    case "student_interest_expressed":
    case "course_interest":
      return "Express Interest submitted";
    case "student_interest_expressed_removed":
      return "Express Interest removed";
    case "student_detail_viewed":
      return "Details viewed";
    case "student_interest_added":
      return "Interest added";
    case "student_interest_removed":
      return "Interest removed";
    case "student_interest_changed":
      return "Interest changed";
    default:
      return outcome?.replace(/_/g, " ") || "Update";
  }
}

function InterestList({
  title,
  icon,
  items,
  empty,
  dateKey,
}: {
  title: string;
  icon: ReactNode;
  items: ProgrammeShortlistItem[];
  empty: string;
  dateKey: "created_at" | "expressed_at";
}) {
  return (
    <div className="space-y-2">
      <h4 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">
        {icon}
        {title} ({items.length})
      </h4>
      {!items.length ? (
        <p className="text-sm text-[var(--text-muted)]">{empty}</p>
      ) : (
        <ul className="space-y-2">
          {items.map((item) => (
            <li
              key={item.id}
              className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-3 py-2.5"
            >
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                {item.interest_scope === "university"
                  ? item.university
                  : item.program || item.university}
              </p>
              {item.interest_scope === "course" ? (
                <p className="mt-0.5 text-xs font-medium text-sky-700 dark:text-sky-300">
                  {item.university}
                </p>
              ) : (
                <p className="mt-0.5 text-[11px] font-semibold uppercase text-[var(--text-muted)]">
                  University
                </p>
              )}
              <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[var(--text-muted)]">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="size-3" aria-hidden />
                  {[item.city, item.country].filter(Boolean).join(", ") || "—"}
                </span>
                {item.study_level ? <span>{item.study_level}</span> : null}
                <span>
                  {dateKey === "expressed_at" && item.expressed_at
                    ? `Submitted ${fmt(item.expressed_at)}`
                    : `Liked ${fmt(item.created_at)}`}
                </span>
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function LeadStudentInterestsPanel({
  leadId,
  studentUserId,
  studentName,
  courseInterest,
  destination,
  university,
  interestType,
  interestSubmittedAt,
}: {
  leadId: string;
  studentUserId?: string | null;
  studentName: string;
  courseInterest?: string | null;
  destination?: string | null;
  university?: string | null;
  interestType?: string | null;
  interestSubmittedAt?: string | null;
}) {
  const router = useRouter();
  const [favourites, setFavourites] = useState<ProgrammeShortlistItem[]>([]);
  const [expressed, setExpressed] = useState<ProgrammeShortlistItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const res = await listLeadStudentInterestsAction(leadId);
    if (!res.ok) {
      setError(res.message);
      setLoading(false);
      return;
    }
    setFavourites(res.favourites);
    setExpressed(res.expressed);
    setLoading(false);
  }, [leadId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!studentUserId) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`lead-interests-${leadId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "programme_shortlist",
          filter: `user_id=eq.${studentUserId}`,
        },
        () => {
          void load();
          router.refresh();
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "leads",
          filter: `id=eq.${leadId}`,
        },
        () => {
          router.refresh();
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [leadId, studentUserId, load, router]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
          <Heart className="size-4 text-rose-500" aria-hidden />
          Student interests
        </h3>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            void load();
          }}
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] px-2 text-[11px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
        >
          <RefreshCw className="size-3" aria-hidden />
          Refresh
        </button>
      </div>

      <div className="grid gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] p-3 text-xs sm:grid-cols-2">
        <p>
          <span className="font-semibold text-[var(--text-muted)]">University: </span>
          <span className="text-[var(--text-primary)]">{university || "—"}</span>
        </p>
        <p>
          <span className="font-semibold text-[var(--text-muted)]">Course interest: </span>
          <span className="text-[var(--text-primary)]">{courseInterest || "—"}</span>
        </p>
        <p>
          <span className="font-semibold text-[var(--text-muted)]">Country / destination: </span>
          <span className="text-[var(--text-primary)]">{destination || "—"}</span>
        </p>
        <p>
          <span className="font-semibold text-[var(--text-muted)]">Interest type: </span>
          <span className="text-[var(--text-primary)]">
            {interestType || "—"}
            {interestSubmittedAt ? ` · ${fmt(interestSubmittedAt)}` : ""}
          </span>
        </p>
      </div>

      {!studentUserId ? (
        <p className="text-sm text-[var(--text-muted)]">
          No Student Portal account linked yet. Interests appear after the student is invited.
        </p>
      ) : loading ? (
        <p className="text-sm text-[var(--text-muted)]">Loading interests…</p>
      ) : error ? (
        <p role="alert" className="text-sm text-rose-600">
          {error}
        </p>
      ) : (
        <div className="space-y-5">
          <InterestList
            title="Expressed Interest"
            icon={<Sparkles className="size-3.5 text-sky-600" aria-hidden />}
            items={expressed}
            empty={`${studentName} has not submitted Express Interest yet.`}
            dateKey="expressed_at"
          />
          <InterestList
            title="Liked / favourites"
            icon={<Heart className="size-3.5 text-rose-500" aria-hidden />}
            items={favourites}
            empty={`${studentName} has not liked any universities or courses yet.`}
            dateKey="created_at"
          />
        </div>
      )}
    </div>
  );
}

export function LeadInterestUpdatesPanel({
  followups,
  studentName,
  leadId,
}: {
  followups: LeadFollowup[];
  studentName: string;
  leadId: string;
}) {
  const router = useRouter();
  const updates = followups.filter((f) => isInterestOutcome(f.outcome));

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`lead-interest-updates-${leadId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "lead_followups",
          filter: `lead_id=eq.${leadId}`,
        },
        () => {
          router.refresh();
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [leadId, router]);

  return (
    <div className="space-y-3">
      <h3 className="text-sm font-bold text-[var(--text-primary)]">Activity / Updates</h3>
      <p className="text-xs text-[var(--text-muted)]">
        Likes, detail views, Express Interest submissions, and interest changes with previous →
        new values where applicable.
      </p>
      {!updates.length ? (
        <p className="text-sm text-[var(--text-muted)]">No student interest updates yet.</p>
      ) : (
        <ol className="space-y-3 border-l border-sky-500/30 pl-4">
          {updates.map((row) => (
            <li key={row.id} className="relative">
              <span className="absolute -left-[1.35rem] top-1 size-2.5 rounded-full bg-sky-500" />
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                {outcomeLabel(row.outcome)}
              </p>
              <p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-[var(--text-secondary)]">
                {row.notes}
              </p>
              <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
                Student: {studentName} · {fmt(row.created_at)}
              </p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
