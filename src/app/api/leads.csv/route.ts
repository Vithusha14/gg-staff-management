
import { NextResponse } from "next/server";
import { getLeads } from "@/lib/leads/server";
import { LEAD_STATUSES, type Lead } from "@/lib/leads/types";
import { requireRole } from "@/lib/auth/server";

function csvCell(value: unknown) {
  let text = value === null || value === undefined ? "" : String(value);

  if (/^[\t\r\n ]*[=+\-@]/.test(text)) {
    text = `'${text}`;
  }

  return `"${text.replace(/"/g, '""')}"`;
}

export async function GET(request: Request) {
  const profile = await requireRole("admin");
  const url = new URL(request.url);

  const requestedStatus = url.searchParams.get("status") ?? "";
  const requestedAssignee = url.searchParams.get("assigned_to") ?? "";
  const rawSourceGroup = url.searchParams.get("source_group") ?? "";

  const requestedSourceGroup: "" | "organic" | "inorganic" =
    rawSourceGroup === "organic" || rawSourceGroup === "inorganic"
      ? rawSourceGroup
      : "";

  const dateFrom = url.searchParams.get("date_from") ?? "";
  const dateTo = url.searchParams.get("date_to") ?? "";

  const filters = {
    search: (url.searchParams.get("search") ?? "").slice(0, 100),

    status:
      requestedStatus === "active" ||
      LEAD_STATUSES.includes(
        requestedStatus as (typeof LEAD_STATUSES)[number],
      )
        ? requestedStatus
        : "",

    source: (url.searchParams.get("source") ?? "").slice(0, 100),

    sourceGroup: requestedSourceGroup,

    assignedTo:
      requestedAssignee === "unassigned" ||
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        requestedAssignee,
      )
        ? requestedAssignee
        : "",

    dateFrom: /^\d{4}-\d{2}-\d{2}$/.test(dateFrom) ? dateFrom : "",
    dateTo: /^\d{4}-\d{2}-\d{2}$/.test(dateTo) ? dateTo : "",

    flaggedOnly: url.searchParams.get("flagged") === "1",

    course: (url.searchParams.get("course") ?? "").slice(0, 100),

    sort: "newest" as const,
    pageSize: 500,
  };

  const leads: Lead[] = [];
  let page = 1;
  let count = 0;

  while (true) {
    const result = await getLeads(
      { ...filters, page },
      profile.role,
      profile.id,
    );

    if (!result.ok) {
      return NextResponse.json(
        {
          error:
            "Lead export is unavailable. Check database readiness and permissions.",
        },
        {
          status: 503,
          headers: { "Cache-Control": "private, no-store" },
        },
      );
    }

    leads.push(...result.leads);
    count = result.count;

    if (leads.length >= count || result.leads.length === 0) {
      break;
    }

    page += 1;
  }

  if (leads.length < count) {
    return NextResponse.json(
      {
        error:
          "Lead export stopped before all matching records could be loaded.",
      },
      {
        status: 503,
        headers: { "Cache-Control": "private, no-store" },
      },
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
    ...leads.map((lead) =>
      columns.map((column) => csvCell(lead[column])).join(","),
    ),
  ].join("\r\n");

  return new Response(`\uFEFF${content}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="leads.csv"',
      "Cache-Control": "private, no-store",
      "X-Export-Total": String(count),
      "X-Export-Truncated": "false",
    },
  });
}
