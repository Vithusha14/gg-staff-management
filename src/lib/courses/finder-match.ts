import { countrySearchText } from "@/lib/courses/format";
import type { Programme, StudyLevel } from "@/lib/courses/types";

export function programmeSearchHaystack(programme: Programme) {
  return [
    programme.program,
    programme.university,
    countrySearchText(programme.country),
    programme.city,
    programme.field,
  ]
    .join(" ")
    .toLowerCase();
}

export function programmeMatchesQuery(programme: Programme, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return programmeSearchHaystack(programme).includes(q);
}

export function universityMatchesQuery(
  university: { name: string; city: string; country: string },
  query: string,
) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [university.name, university.city, countrySearchText(university.country)]
    .join(" ")
    .toLowerCase()
    .includes(q);
}

export function programmePassesFilters(
  programme: Programme,
  filters: {
    query: string;
    countries: string[];
    universities: string[];
    levels: StudyLevel[];
    levelTab: "all" | StudyLevel | "universities" | "shortlist";
    shortlistIds: Set<string>;
  },
) {
  if (filters.levelTab === "shortlist" && !filters.shortlistIds.has(programme.id)) return false;
  if (
    filters.levelTab !== "all" &&
    filters.levelTab !== "universities" &&
    filters.levelTab !== "shortlist" &&
    programme.study_level !== filters.levelTab
  ) {
    return false;
  }
  if (filters.countries.length && !filters.countries.includes(programme.country)) return false;
  if (filters.universities.length && !filters.universities.includes(programme.university)) return false;
  if (filters.levels.length && !filters.levels.includes(programme.study_level)) return false;
  return programmeMatchesQuery(programme, filters.query);
}
