import { NextResponse } from "next/server";
import { requireAnyRole } from "@/lib/auth/server";
import { getFilteredLeadRows, parseLeadReportFilters } from "@/lib/reports/lead-report";

function csvCell(value: unknown) {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[\t\r\n ]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export async function GET(request: Request) {
  await requireAnyRole(["admin", "hr_manager"]);
  const url = new URL(request.url);
  const filters = parseLeadReportFilters(url.searchParams);
  const result = await getFilteredLeadRows(filters, 10000);
  if (!result.ok) {
    return NextResponse.json({ error: "Lead report could not be generated." }, { status: 500 });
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
  const rows = result.rows.map((row) =>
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
  const csv = [headings.map(csvCell).join(","), ...rows].join("\r\n");
  return new Response(`\uFEFF${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="lead-report.csv"',
      "Cache-Control": "private, no-store",
    },
  });
}
