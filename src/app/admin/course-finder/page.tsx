import type { Metadata } from "next";
import { CourseFinderPage } from "@/components/courses/course-finder-page";
import { listProgrammeShortlistAction } from "@/app/course-finder-actions";
import { requireRole } from "@/lib/auth/server";
import { loadProgrammesFromCsv } from "@/lib/courses/load-programmes";

export const metadata: Metadata = { title: "Course Finder | Global Guidance" };

export default async function AdminCourseFinderPage() {
  const profile = await requireRole("admin");
  const [programmes, shortlist] = await Promise.all([
    loadProgrammesFromCsv(),
    listProgrammeShortlistAction(),
  ]);
  return (
    <CourseFinderPage
      programmes={programmes}
      basePath="/admin/course-finder"
      preparedByName={profile.fullName}
      initialShortlistIds={shortlist.ok ? shortlist.ids : []}
    />
  );
}
