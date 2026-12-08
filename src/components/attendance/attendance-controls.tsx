"use client";

import { useActionState } from "react";
import {
  checkInAction,
  checkOutAction,
  type AttendanceActionState,
} from "@/app/attendance-actions";

const initialState: AttendanceActionState = {};

function ActionMessage({ state }: { state: AttendanceActionState }) {
  if (!state.message) return null;
  return (
    <p
      role={state.status === "success" ? "status" : "alert"}
      className={
        state.status === "success"
          ? "text-sm text-emerald-700"
          : "text-sm text-red-700"
      }
    >
      {state.message}
    </p>
  );
}

export function CheckInControl() {
  const [state, formAction, isPending] = useActionState(
    checkInAction,
    initialState,
  );
  return (
    <form action={formAction} className="space-y-2">
      <button
        type="submit"
        disabled={isPending}
        className="rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isPending ? "Checking in..." : "Check in"}
      </button>
      <ActionMessage state={state} />
    </form>
  );
}

export function CheckOutControl({ id }: { id: string }) {
  const [state, formAction, isPending] = useActionState(
    checkOutAction,
    initialState,
  );
  return (
    <form action={formAction} className="space-y-2">
      <input type="hidden" name="id" value={id} />
      <button
        type="submit"
        disabled={isPending || state.status === "success"}
        className="rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isPending ? "Checking out..." : state.status === "success" ? "Checked out" : "Check out"}
      </button>
      <ActionMessage state={state} />
    </form>
  );
}
