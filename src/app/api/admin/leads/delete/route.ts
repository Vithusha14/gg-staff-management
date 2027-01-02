import { NextResponse } from "next/server";
import { deleteLeadAsAdmin } from "@/lib/admin/delete-records";

export async function POST(request: Request) {
  let leadId = "";
  try {
    const body = (await request.json()) as { leadId?: unknown };
    leadId = typeof body.leadId === "string" ? body.leadId : "";
  } catch {
    return NextResponse.json(
      { status: "error", message: "Invalid lead." },
      { status: 400 },
    );
  }

  const result = await deleteLeadAsAdmin(leadId);
  return NextResponse.json(
    { status: result.status, message: result.message },
    { status: result.status === "success" ? 200 : result.httpStatus },
  );
}
