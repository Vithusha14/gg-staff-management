import "server-only";
import { readFile } from "fs/promises";
import path from "path";
import type { Programme, StudyLevel } from "@/lib/courses/types";
import { attachStoredUniversityLogos } from "@/lib/courses/university-logos";
import { createClient } from "@/lib/supabase/server";

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      continue;
    }
    if (ch === ",") {
      row.push(cell);
      cell = "";
      continue;
    }
    if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && next === "\n") i++;
      row.push(cell);
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
      cell = "";
      continue;
    }
    cell += ch;
  }
  if (cell.length || row.length) {
    row.push(cell);
    if (row.some((c) => c.trim())) rows.push(row);
  }
  return rows;
}

function normalizeLevel(raw: string): StudyLevel {
  const v = raw.trim().toLowerCase();
  if (v === "diploma" || v === "foundation" || v === "year1" || v === "year2" || v === "top-up") {
    return "Diploma";
  }
  if (v === "undergraduate" || v === "ug") return "Undergraduate";
  if (
    v === "postgraduate" ||
    v === "pg" ||
    v === "mba" ||
    v === "masters" ||
    v === "phd"
  ) {
    return "Postgraduate";
  }
  return "Other";
}

export async function loadProgrammesFromCsv(): Promise<Programme[]> {
  const filePath = path.join(process.cwd(), "public", "data", "programmes.csv");
  const raw = await readFile(filePath, "utf8");
  const table = parseCsv(raw);
  if (table.length < 2) return [];

  const header = table[0].map((h) => h.trim().toLowerCase());
  const idx = (name: string) => header.indexOf(name);

  return table.slice(1).map((cols) => {
    const tuitionRaw = cols[idx("tuition_amount")]?.trim() ?? "";
    const tuition =
      tuitionRaw === "" ? null : Number.parseFloat(tuitionRaw.replace(/,/g, ""));
    return {
      id: cols[idx("id")]?.trim() || crypto.randomUUID(),
      university: cols[idx("university")]?.trim() || "",
      country: cols[idx("country")]?.trim() || "",
      city: cols[idx("city")]?.trim() || "",
      program: cols[idx("program")]?.trim() || "",
      study_level: normalizeLevel(cols[idx("study_level")] ?? ""),
      duration: cols[idx("duration")]?.trim() || "",
      intake: cols[idx("intake")]?.trim() || "",
      tuition_amount: Number.isFinite(tuition) ? tuition : null,
      currency: cols[idx("currency")]?.trim() || "GBP",
      ielts: cols[idx("ielts")]?.trim() || "",
      entry_requirements: cols[idx("entry_requirements")]?.trim() || "",
      scholarship: cols[idx("scholarship")]?.trim() || "",
      ranking: cols[idx("ranking")]?.trim() || "",
      website: cols[idx("website")]?.trim() || "",
      university_website: cols[idx("website")]?.trim() || "",
      field: cols[idx("field")]?.trim() || "",
      application_route: cols[idx("application_route")]?.trim() || "",
      staff_notes: cols[idx("staff_notes")]?.trim() || "",
    };
  });
}

type DbCourseRow = {
  id: string;
  course_name: string;
  level: string | null;
  duration: string | null;
  intakes: string | null;
  tuition_fee: number | null;
  currency: string | null;
  scholarship: string | null;
  academic_entry_requirements: string | null;
  english_requirements: string | null;
  website: string | null;
  ranking: string | null;
  subject_area: string | null;
  programme_key: string | null;
  universities:
    | {
        name: string | null;
        country: string | null;
        city: string | null;
        ranking: string | null;
        website: string | null;
      }
    | {
        name: string | null;
        country: string | null;
        city: string | null;
        ranking: string | null;
        website: string | null;
      }[]
    | null;
  application_portals:
    | { portal_code: string | null; full_name: string | null }
    | { portal_code: string | null; full_name: string | null }[]
    | null;
};

function firstRel<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

async function loadProgrammesFromDb(): Promise<Programme[]> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("courses")
      .select(
        "id, course_name, level, duration, intakes, tuition_fee, currency, scholarship, academic_entry_requirements, english_requirements, website, ranking, subject_area, programme_key, universities(name, country, city, ranking, website), application_portals(portal_code, full_name)",
      )
      .eq("intake_status", "open")
      .limit(5000);
    if (error || !data?.length) return [];

    return (data as DbCourseRow[]).map((row) => {
      const uni = firstRel(row.universities);
      const portal = firstRel(row.application_portals);
      return {
        id: row.programme_key?.trim() || row.id,
        university: uni?.name?.trim() || "",
        country: uni?.country?.trim() || "",
        city: uni?.city?.trim() || "",
        program: row.course_name?.trim() || "",
        study_level: normalizeLevel(row.level ?? ""),
        duration: row.duration?.trim() || "",
        intake: row.intakes?.trim() || "",
        tuition_amount:
          row.tuition_fee == null || !Number.isFinite(Number(row.tuition_fee))
            ? null
            : Number(row.tuition_fee),
        currency: row.currency?.trim() || "GBP",
        ielts: row.english_requirements?.trim() || "",
        entry_requirements: row.academic_entry_requirements?.trim() || "",
        scholarship: row.scholarship?.trim() || "",
        ranking: row.ranking?.trim() || uni?.ranking?.trim() || "",
        website: row.website?.trim() || uni?.website?.trim() || "",
        university_website: uni?.website?.trim() || row.website?.trim() || "",
        field: row.subject_area?.trim() || "",
        application_route: portal
          ? `${portal.portal_code ?? ""} ${portal.full_name ?? ""}`.trim()
          : "",
        staff_notes: "db",
      };
    });
  } catch {
    return [];
  }
}

/**
 * Prefer DB courses when present; fill remaining CSV rows that are not already
 * covered by programme_key / id overlap. CSV is never deleted - it remains the
 * catalogue fallback until masters are fully populated.
 */
export async function loadProgrammes(): Promise<Programme[]> {
  const [dbRows, csvRows] = await Promise.all([
    loadProgrammesFromDb(),
    loadProgrammesFromCsv(),
  ]);

  if (dbRows.length === 0) return attachStoredUniversityLogos(csvRows);

  const seen = new Set(dbRows.map((p) => p.id.toLowerCase()));
  const seenNames = new Set(
    dbRows.map((p) => `${p.university.toLowerCase()}::${p.program.toLowerCase()}`),
  );

  const merged = [...dbRows];
  for (const row of csvRows) {
    const key = row.id.toLowerCase();
    const nameKey = `${row.university.toLowerCase()}::${row.program.toLowerCase()}`;
    if (seen.has(key) || seenNames.has(nameKey)) continue;
    merged.push(row);
  }
  return attachStoredUniversityLogos(merged);
}
