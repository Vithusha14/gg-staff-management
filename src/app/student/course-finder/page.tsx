import type { Metadata } from "next";
import { CourseFinder } from "@/components/courses/course-finder";
import { listProgrammeShortlistAction } from "@/app/course-finder-actions";
import { requireRole } from "@/lib/auth/server";
import { loadProgrammesFromCsv } from "@/lib/courses/load-programmes";

export const metadata: Metadata = { title: "Course Finder | Global Guidance" };

export default async function StudentCourseFinderPage() {
  const profile = await requireRole("student");
  const [programmes, shortlist] = await Promise.all([
    loadProgrammesFromCsv(),
    listProgrammeShortlistAction(),
  ]);
  return (
    <CourseFinder
      programmes={programmes}
      basePath="/student/course-finder"
      preparedByName={profile.fullName}
      initialShortlistIds={shortlist.ok ? shortlist.ids : []}
      mode="student"
    />
  );
}
