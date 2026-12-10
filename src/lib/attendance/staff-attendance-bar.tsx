"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CheckOutControl } from "@/components/attendance/attendance-controls";

// These pages already show their own attendance panel.
const HIDDEN_ON = ["/staff/dashboard", "/staff/task-board"];

type Props = {
  state: "not_checked_in" | "checked_in";
  attendanceId: string | null;
  checkedInAt: string | null;
};

export function StaffAttendanceBar({ state, attendanceId, checkedInAt }: Props) {
  const pathname = usePathname();
  if (HIDDEN_ON.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return null;

  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3 shadow-sm dark:border-slate-800 dark:bg-slate-900/60">
      <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
        {state === "checked_in" ? `Checked in at ${checkedInAt ?? "--:--"}` : "You have not checked in yet"}
      </p>
      {state === "checked_in" && attendanceId ? (
        <CheckOutControl id={attendanceId} />
      ) : (
        <Link
          href="/staff/dashboard"
          className="rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700"
        >
          Go to check-in
        </Link>
      )}
    </div>
  );
}