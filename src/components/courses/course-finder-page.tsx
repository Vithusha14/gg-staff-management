import { Suspense } from "react";
import { CourseFinder } from "@/components/courses/course-finder";
import type { Programme } from "@/lib/courses/types";

export function CourseFinderPage({
  programmes,
  basePath,
  preparedByName,
  initialShortlistIds = [],
  mode = "staff",
}: {
  programmes: Programme[];
  basePath: string;
  preparedByName: string;
  initialShortlistIds?: string[];
  mode?: "staff" | "student";
}) {
  return (
    <Suspense
      fallback={
        <p className="text-sm text-[var(--text-muted)]">Loading Course Finder…</p>
      }
    >
      <CourseFinder
        programmes={programmes}
        basePath={basePath}
        preparedByName={preparedByName}
        initialShortlistIds={initialShortlistIds}
        mode={mode}
      />
    </Suspense>
  );
}
