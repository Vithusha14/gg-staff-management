import type { Metadata } from "next";
import { MyInterestsPanel } from "@/components/student/my-interests-panel";
import { listProgrammeShortlistAction } from "@/app/course-finder-actions";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export const metadata: Metadata = {
  title: "My Interests | Global Guidance",
};

export default async function StudentInterestsPage() {
  const profile = await requireRole("student");
  const shortlist = await listProgrammeShortlistAction();

  const favourites = shortlist.ok ? shortlist.favourites : [];
  const expressed = shortlist.ok ? shortlist.expressed : [];

  return (
    <div className="space-y-5">
      <header className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-sky-700 dark:text-sky-400">
          Student portal
        </p>
        <h1 className="mt-1 text-2xl font-bold text-[var(--text-primary)]">My Interests</h1>
        <p className="mt-1 max-w-2xl text-sm text-[var(--text-secondary)]">
          Liked items are your favourites. Express Interest tells Global Guidance you are
          seriously considering a university or course and updates your lead for staff.
        </p>
        <p className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
          {favourites.length} liked · {expressed.length} expressed
        </p>
      </header>

      {!shortlist.ok ? (
        <p
          role="alert"
          className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-700"
        >
          {shortlist.message}
        </p>
      ) : (
        <MyInterestsPanel
          initialFavourites={favourites}
          initialExpressed={expressed}
          userId={profile.id}
        />
      )}
    </div>
  );
}
