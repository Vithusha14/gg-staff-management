import "server-only";
import { readFile } from "fs/promises";
import path from "path";
import type { Programme, StudyLevel } from "@/lib/courses/types";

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
  if (v === "diploma") return "Diploma";
  if (v === "undergraduate") return "Undergraduate";
  if (v === "postgraduate") return "Postgraduate";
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
      field: cols[idx("field")]?.trim() || "",
      application_route: cols[idx("application_route")]?.trim() || "",
      staff_notes: cols[idx("staff_notes")]?.trim() || "",
    };
  });
}

