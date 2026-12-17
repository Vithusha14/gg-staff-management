import type { Metadata } from "next";
import { CourseFinderPage } from "@/components/courses/course-finder-page";
import { listProgrammeShortlistAction } from "@/app/course-finder-actions";
import { requireRole } from "@/lib/auth/server";
import { loadProgrammes } from "@/lib/courses/load-programmes";

export const instant = false;

export const metadata: Metadata = { title: "Course Finder | Global Guidance" };

export default async function HrCourseFinderPage() {
  const profile = await requireRole("hr_manager");
  const [programmes, shortlist] = await Promise.all([
    loadProgrammes(),
    listProgrammeShortlistAction(),
  ]);
  return (
    <CourseFinderPage
      programmes={programmes}
      basePath="/hr/course-finder"
      preparedByName={profile.fullName}
      initialShortlistIds={shortlist.ok ? shortlist.ids : []}
    />
  );
}
