"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Heart, MapPin, Search, Sparkles, Trash2 } from "lucide-react";
import {
  expressProgrammeInterestAction,
  removeExpressedInterestAction,
  toggleProgrammeShortlistAction,
  toggleUniversityFavouriteAction,
  type ProgrammeShortlistItem,
} from "@/app/course-finder-actions";
import { createClient } from "@/lib/supabase/client";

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

type Tab = "liked" | "expressed";

export function MyInterestsPanel({
  initialFavourites,
  initialExpressed,
  userId,
}: {
  initialFavourites: ProgrammeShortlistItem[];
  initialExpressed: ProgrammeShortlistItem[];
  userId: string;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("liked");
  const [favourites, setFavourites] = useState(initialFavourites);
  const [expressed, setExpressed] = useState(initialExpressed);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    setFavourites(initialFavourites);
    setExpressed(initialExpressed);
  }, [initialFavourites, initialExpressed]);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`interests-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "programme_shortlist",
          filter: `user_id=eq.${userId}`,
        },
        () => {
          router.refresh();
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId, router]);

  const items = tab === "liked" ? favourites : expressed;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) =>
      [item.university, item.program, item.country, item.city, item.study_level]
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [items, query]);

  function removeFavourite(item: ProgrammeShortlistItem) {
    setNotice(null);
    setError(null);
    setPendingId(item.programme_id);
    start(async () => {
      const res =
        item.interest_scope === "university"
          ? await toggleUniversityFavouriteAction({
              university: item.university,
              country: item.country,
              city: item.city,
            })
          : await toggleProgrammeShortlistAction({
              id: item.programme_id,
              university: item.university,
              program: item.program,
              study_level: item.study_level as
                | "Diploma"
                | "Undergraduate"
                | "Postgraduate"
                | "Other",
              country: item.country,
              city: item.city,
              duration: "",
              intake: "",
              tuition_amount: null,
              currency: "",
              ielts: "",
              field: "",
            });
      setPendingId(null);
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setFavourites((prev) => prev.filter((row) => row.programme_id !== item.programme_id));
      setNotice(res.message);
      router.refresh();
    });
  }

  function removeExpressed(item: ProgrammeShortlistItem) {
    setNotice(null);
    setError(null);
    setPendingId(item.programme_id);
    start(async () => {
      const res = await removeExpressedInterestAction({
        programmeId: item.programme_id,
      });
      setPendingId(null);
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setExpressed((prev) => prev.filter((row) => row.programme_id !== item.programme_id));
      setNotice(res.message);
      router.refresh();
    });
  }

  function expressFromLiked(item: ProgrammeShortlistItem) {
    setNotice(null);
    setError(null);
    setPendingId(`express-${item.programme_id}`);
    start(async () => {
      const res = await expressProgrammeInterestAction({
        id: item.programme_id,
        university: item.university,
        program: item.program,
        study_level: item.study_level,
        country: item.country,
        city: item.city,
        scope: item.interest_scope,
      });
      setPendingId(null);
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setNotice(res.message);
      setTab("expressed");
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <label className="relative block min-w-[16rem] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search university, course or country…"
            className="h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-card)] pl-9 pr-3 text-sm text-[var(--text-primary)] outline-none focus:border-sky-500"
          />
        </label>
        <Link
          href="/student/course-finder"
          className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-sky-600 px-4 text-sm font-bold text-white hover:bg-sky-500"
        >
          <Heart className="size-4" aria-hidden />
          Browse Course Finder
        </Link>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab("liked")}
          className={`inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-bold ${
            tab === "liked"
              ? "bg-rose-600 text-white"
              : "border border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
          }`}
        >
          <Heart className="size-3.5" aria-hidden />
          Liked ({favourites.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("expressed")}
          className={`inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-bold ${
            tab === "expressed"
              ? "bg-sky-600 text-white"
              : "border border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
          }`}
        >
          <Sparkles className="size-3.5" aria-hidden />
          Expressed Interest ({expressed.length})
        </button>
      </div>

      {notice ? (
        <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-600">
          {error}
        </p>
      ) : null}

      {!items.length ? (
        <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--bg-card)] px-4 py-12 text-center">
          <p className="text-sm text-[var(--text-muted)]">
            {tab === "liked"
              ? "No liked universities or courses yet. Tap the heart in Course Finder."
              : "No Express Interest submissions yet. Open a programme and click Express Interest when you are ready."}
          </p>
          <Link
            href="/student/course-finder"
            className="mt-4 inline-flex text-sm font-semibold text-sky-700 dark:text-sky-300"
          >
            Go to Course Finder →
          </Link>
        </div>
      ) : (
        <ul className="grid gap-3">
          {filtered.map((item) => (
            <li
              key={`${tab}-${item.id}`}
              className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-base font-bold text-[var(--text-primary)]">
                    {item.interest_scope === "university"
                      ? item.university
                      : item.program || item.university}
                  </p>
                  {item.interest_scope === "course" ? (
                    <p className="mt-1 text-sm font-semibold text-sky-700 dark:text-sky-300">
                      {item.university}
                    </p>
                  ) : (
                    <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                      University favourite
                    </p>
                  )}
                  <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-muted)]">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="size-3.5" aria-hidden />
                      {[item.city, item.country].filter(Boolean).join(", ") || "—"}
                    </span>
                    {item.study_level ? (
                      <span className="rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 font-semibold text-[var(--text-secondary)]">
                        {item.study_level}
                      </span>
                    ) : null}
                    <span>
                      {tab === "expressed" && item.expressed_at
                        ? `Submitted ${fmt(item.expressed_at)}`
                        : `Liked ${fmt(item.created_at)}`}
                    </span>
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {tab === "liked" && !item.is_expressed ? (
                    <button
                      type="button"
                      disabled={pending && pendingId === `express-${item.programme_id}`}
                      onClick={() => expressFromLiked(item)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-sky-600 px-3 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
                    >
                      <Sparkles className="size-3.5" aria-hidden />
                      Express Interest
                    </button>
                  ) : null}
                  {tab === "liked" && item.is_expressed ? (
                    <span className="inline-flex h-9 items-center rounded-xl bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      Also expressed
                    </span>
                  ) : null}
                  <button
                    type="button"
                    disabled={pending && pendingId === item.programme_id}
                    onClick={() =>
                      tab === "liked" ? removeFavourite(item) : removeExpressed(item)
                    }
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-rose-500/40 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-500/10 disabled:opacity-50 dark:text-rose-300"
                  >
                    <Trash2 className="size-3.5" aria-hidden />
                    {pending && pendingId === item.programme_id ? "Removing…" : "Remove"}
                  </button>
                </div>
              </div>
            </li>
          ))}
          {!filtered.length ? (
            <li className="rounded-2xl border border-dashed border-[var(--border)] px-4 py-8 text-center text-sm text-[var(--text-muted)]">
              No items match “{query}”.
            </li>
          ) : null}
        </ul>
      )}
    </div>
  );
}
