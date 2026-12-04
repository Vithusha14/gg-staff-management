import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth/server";
import {
  getFilteredLeadRows,
  parseLeadReportFilters,
  type LeadReportRow,
} from "@/lib/reports/lead-report";

function csvCell(value: unknown) {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[\t\r\n ]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export async function GET(request: Request) {
  await requireRole("admin");
  const url = new URL(request.url);
  const filters = parseLeadReportFilters(url.searchParams);
  const rows: LeadReportRow[] = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const result = await getFilteredLeadRows(filters, pageSize, offset);
    if (!result.ok) {
      return NextResponse.json({ error: "Lead report could not be generated." }, { status: 500 });
    }
    rows.push(...result.rows);
    if (result.rows.length < pageSize) break;
  }
  const headings = [
    "Lead ID",
    "Student name",
    "Email",
    "Phone",
    "Course interest",
    "Source",
    "Status",
    "Created at",
    "Assigned profile ID",
  ];
  const csvRows = rows.map((row) =>
    [
      row.id,
      row.student_name,
      row.student_email,
      row.student_phone,
      row.course_interest,
      row.source,
      row.status,
      row.created_at,
      row.assigned_to,
    ]
      .map(csvCell)
      .join(","),
  );
  const csv = [headings.map(csvCell).join(","), ...csvRows].join("\r\n");
  return new Response(`\uFEFF${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="lead-report.csv"',
      "Cache-Control": "private, no-store",
    },
  });
}
