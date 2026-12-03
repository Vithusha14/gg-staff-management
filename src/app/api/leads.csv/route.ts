import { NextResponse } from "next/server";
import { getLeads } from "@/lib/leads/server";
import { LEAD_STATUSES } from "@/lib/leads/types";
import { requireAnyRole } from "@/lib/auth/server";

function csvCell(value: unknown) {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[\t\r\n ]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export async function GET(request: Request) {
  const profile = await requireAnyRole(["admin", "hr_manager", "staff"]);
  const url = new URL(request.url);
  const requestedStatus = url.searchParams.get("status") ?? "";
  const requestedAssignee = url.searchParams.get("assigned_to") ?? "";
  const filters = {
    search: (url.searchParams.get("search") ?? "").slice(0, 100),
    status: LEAD_STATUSES.includes(requestedStatus as (typeof LEAD_STATUSES)[number])
      ? requestedStatus
      : "",
    source: (url.searchParams.get("source") ?? "").slice(0, 100),
    assignedTo:
      requestedAssignee === "unassigned" ||
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestedAssignee)
        ? requestedAssignee
        : "",
    page: 1,
    pageSize: 10000,
  };
  const result = await getLeads(filters, profile.role, profile.id);
  if (!result.ok) {
    return NextResponse.json(
      { error: "Lead export is unavailable. Check database readiness and permissions." },
      { status: 503, headers: { "Cache-Control": "private, no-store" } },
    );
  }
  const columns = [
    "id",
    "student_name",
    "student_email",
    "student_phone",
    "course_interest",
    "source",
    "status",
    "notes",
    "assigned_to",
    "created_at",
    "updated_at",
  ] as const;
  const content = [
    columns.map(csvCell).join(","),
    ...result.leads.map((lead) => columns.map((column) => csvCell(lead[column])).join(",")),
  ].join("\r\n");
  return new Response(`\uFEFF${content}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="leads.csv"',
      "Cache-Control": "private, no-store",
      "X-Export-Total": String(result.count),
      "X-Export-Truncated": String(result.count > result.leads.length),
    },
  });
}
