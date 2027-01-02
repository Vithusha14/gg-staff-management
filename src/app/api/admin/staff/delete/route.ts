import { NextResponse } from "next/server";
import { deleteStaffAsAdmin } from "@/lib/admin/delete-records";

export async function POST(request: Request) {
  let staffId = "";
  try {
    const body = (await request.json()) as { staffId?: unknown };
    staffId = typeof body.staffId === "string" ? body.staffId : "";
  } catch {
    return NextResponse.json(
      { status: "error", message: "Invalid staff account." },
      { status: 400 },
    );
  }

  const result = await deleteStaffAsAdmin(staffId);
  return NextResponse.json(
    { status: result.status, message: result.message },
    { status: result.status === "success" ? 200 : result.httpStatus },
  );
}
