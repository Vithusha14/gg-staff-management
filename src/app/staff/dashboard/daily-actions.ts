"use server";

// src/app/staff/dashboard/daily-actions.ts
//
// Official attendance (check-in / check-out time) is written to the existing
// `attendance` table, so HR's current attendance pages keep working.
// Plan details and the evening report go to `staff_daily_attendance`.

import { revalidatePath } from "next/cache";
import { requireAnyRole, requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import {
  DECLARATIONS,
  FOCUS_AREAS,
  LATE_AFTER,
  TASK_STATUSES,
  TIMEZONE,
  WORK_MODES,
  isDoneStatus,
  leadName,
  leadStage,
  type ActionResult,
} from "./daily-config";

type Supabase = Awaited<ReturnType<typeof createClient>>;

type CheckInInput = {
  workMode: string;
  mood: number;
  focus: string;
  latitude: number | null;
  longitude: number | null;
  focusAreas: string[];
  studentIds: string[];
  extraNames: string[];
};

type ReportInput = {
  summary: string;
  incomplete: string;
  incompleteReason: string;
  completion: number;
  leadsContacted: number;
  registrations: number;
  offers: number;
  escalations: string;
  tomorrow: string;
  declaration: string;
};

function colomboNow() {
  const now = new Date();
  return {
    now,
    date: now.toLocaleDateString("en-CA", { timeZone: TIMEZONE }),
  };
}

const clockOf = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-GB", {
    timeZone: TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

function failMessage(base: string, error: { message: string; code?: string }) {
  console.error(`[staff daily] ${base}:`, error.message);
  if (error.code === "PGRST205") {
    return "The daily attendance table is not set up yet. Ask an administrator to run the setup SQL.";
  }
  return process.env.NODE_ENV !== "production" ? `${base} (${error.message})` : base;
}

function refresh() {
  revalidatePath("/staff", "layout");
  revalidatePath("/admin/staff/dashboard");
  revalidatePath("/admin/staff/activity");
  revalidatePath("/hr/dashboard");
}

/* ------------------------------------------------------------------ */
/* Official attendance row                                             */
/* ------------------------------------------------------------------ */

async function ensureAttendance(supabase: Supabase, userId: string, date: string) {
  const existing = await supabase
    .from("attendance")
    .select("id, check_in_at")
    .eq("employee_id", userId)
    .eq("work_date", date)
    .maybeSingle();
  if (existing.data) {
    return { ok: true as const, checkInAt: String(existing.data.check_in_at), existed: true };
  }

  // The database normally records the time itself. If a NOT NULL error says it
  // does not, retry with the server time.
  let res = await supabase
    .from("attendance")
    .insert({ employee_id: userId, work_date: date })
    .select("id, check_in_at")
    .single();
  if (res.error && res.error.code === "23502") {
    res = await supabase
      .from("attendance")
      .insert({ employee_id: userId, work_date: date, check_in_at: new Date().toISOString() })
      .select("id, check_in_at")
      .single();
  }
  if (res.error?.code === "23505") {
    // Double click / parallel request: the row already exists, so reuse it.
    const again = await supabase
      .from("attendance")
      .select("id, check_in_at")
      .eq("employee_id", userId)
      .eq("work_date", date)
      .maybeSingle();
    if (again.data) {
      return { ok: true as const, checkInAt: String(again.data.check_in_at), existed: true };
    }
  }
  if (res.error || !res.data) {
    return { ok: false as const, error: res.error ?? { message: "No row returned" } };
  }
  return { ok: true as const, checkInAt: String(res.data.check_in_at), existed: false };
}

/* ------------------------------------------------------------------ */
/* Task helpers                                                        */
/* ------------------------------------------------------------------ */

type TaskShape = { dueKey: string; hasCreatedBy: boolean; hasDescription: boolean };

// Detects your tasks table's column names from an existing row, so inserts
// do not break when a column is named differently (due_at vs due_date, etc.).
async function taskShape(supabase: Supabase, userId: string): Promise<TaskShape> {
  const { data } = await supabase.from("tasks").select("*").eq("assigned_to", userId).limit(1);
  const keys = new Set(Object.keys((data?.[0] as Record<string, unknown> | undefined) ?? {}));
  const known = keys.size > 0;
  return {
    dueKey: ["due_at", "due_date", "due_on", "deadline"].find((k) => keys.has(k)) ?? "due_at",
    hasCreatedBy: known ? keys.has("created_by") : true,
    hasDescription: known ? keys.has("description") : true,
  };
}

function buildTaskRow(
  shape: TaskShape,
  userId: string,
  title: string,
  priority: string,
  due: string,
  description?: string,
): Record<string, unknown> {
  const row: Record<string, unknown> = {
    title,
    priority,
    status: "todo",
    assigned_to: userId,
    [shape.dueKey]: due,
  };
  if (shape.hasCreatedBy) row.created_by = userId;
  if (shape.hasDescription && description) row.description = description;
  return row;
}

/* ------------------------------------------------------------------ */
/* Actions                                                             */
/* ------------------------------------------------------------------ */

export async function checkInAction(input: CheckInInput): Promise<ActionResult> {
  const profile = await requireRole("staff");
  const supabase = await createClient();

  if (!WORK_MODES.some((m) => m.value === input.workMode)) {
    return { ok: false, message: "Select a valid work mode." };
  }
  if (!Number.isInteger(input.mood) || input.mood < 1 || input.mood > 5) {
    return { ok: false, message: "Select how you are feeling today." };
  }
  const { date } = colomboNow();

  // A closed attendance session cannot be reopened on the same day.
  const todayRow = await supabase
    .from("attendance")
    .select("id, check_out_at")
    .eq("employee_id", profile.id)
    .eq("work_date", date)
    .maybeSingle();
  if (todayRow.data?.check_out_at) {
    return {
      ok: false,
      message: "You have already checked out for today. You can check in again on the next working day.",
    };
  }

  const details = await supabase
    .from("staff_daily_attendance")
    .select("id")
    .eq("user_id", profile.id)
    .eq("work_date", date)
    .maybeSingle();
  if (details.error) {
    return { ok: false, message: failMessage("Today's plan could not be checked", details.error) };
  }
  const planAlreadySaved = Boolean(details.data);

  // 1) Official attendance (time recorded by the database)
  const att = await ensureAttendance(supabase, profile.id, date);
  if (!att.ok) return { ok: false, message: failMessage("Check-in could not be saved", att.error) };

  // 2) Plan details
  const recordedClock = clockOf(att.checkInAt);
  if (!planAlreadySaved) {
    const inserted = await supabase.from("staff_daily_attendance").insert({
      user_id: profile.id,
      work_date: date,
      check_in_at: att.checkInAt,
      work_mode: input.workMode,
      mood: input.mood,
      focus: input.focus.trim().slice(0, 200) || null,
      is_late: recordedClock > LATE_AFTER,
      latitude: input.latitude,
      longitude: input.longitude,
    });
    if (inserted.error) {
      return { ok: false, message: failMessage("Your plan could not be saved", inserted.error) };
    }
  }

  // 3) Build today's task list
  const dueDate = new Date(`${date}T18:00:00+05:30`).toISOString();
  const shape = await taskShape(supabase, profile.id);
  const titles = new Set<string>();
  const rows: Record<string, unknown>[] = [];
  const addTask = (title: string, priority = "normal") => {
    const clean = title.trim().slice(0, 160);
    if (!clean || titles.has(clean.toLowerCase())) return;
    titles.add(clean.toLowerCase());
    rows.push(buildTaskRow(shape, profile.id, clean, priority, dueDate, "Generated from your morning plan."));
  };

  const { data: myLeads } = await supabase
    .from("leads")
    .select("*")
    .eq("assigned_to", profile.id)
    .limit(200);
  const leadRows = (myLeads ?? []) as Record<string, unknown>[];

  for (const area of FOCUS_AREAS.filter((a) => input.focusAreas.includes(a.key))) {
    if (area.stages.length === 0) {
      addTask(area.taskPrefix);
      continue;
    }
    const matches = leadRows
      .filter((l) => {
        const st = leadStage(l);
        return st && (area.stages as readonly string[]).includes(st);
      })
      .slice(0, 25);
    if (matches.length === 0) addTask(`${area.label}: review pending items`);
    else matches.forEach((l) => addTask(`${area.taskPrefix}: ${leadName(l)}`));
  }

  const wanted = new Set(input.studentIds.slice(0, 50));
  leadRows.filter((l) => wanted.has(String(l.id))).forEach((l) => addTask(`Follow up: ${leadName(l)}`, "high"));
  input.extraNames.slice(0, 50).forEach((n) => addTask(`Follow up: ${n}`));

  if (rows.length) {
    const existingTasks = await supabase.from("tasks").select("*").eq("assigned_to", profile.id).limit(250);
    if (existingTasks.error) {
      return { ok: false, message: failMessage("Your plan was saved, but today's task list could not be checked", existingTasks.error) };
    }
    const existingToday = new Set(
      ((existingTasks.data ?? []) as Record<string, unknown>[])
        .filter((task) => String(task[shape.dueKey] ?? "").slice(0, 10) === date)
        .map((task) => String(task.title ?? "").trim().toLocaleLowerCase()),
    );
    const missingRows = rows.filter((row) => !existingToday.has(String(row.title).toLocaleLowerCase()));
    const tasks = missingRows.length ? await supabase.from("tasks").insert(missingRows.slice(0, 60)) : { error: null };
    if (tasks.error) {
      console.error("[staff daily] task generation:", tasks.error.message);
      return { ok: false, message: failMessage("Your plan was saved, but tasks could not be generated", tasks.error) };
    }
    refresh();
    return {
      ok: true,
      message: missingRows.length
        ? `Plan saved. ${Math.min(missingRows.length, 60)} tasks added to your board.`
        : "Plan saved. Today's task board is already up to date.",
    };
  }
  refresh();
  return { ok: true, message: planAlreadySaved ? "Your plan is already saved." : att.existed ? "Plan saved." : `Checked in at ${recordedClock}.` };
}

export async function quickAddTaskAction(title: string): Promise<ActionResult> {
  const profile = await requireRole("staff");
  const supabase = await createClient();
  const clean = title.trim().slice(0, 160);
  if (!clean) return { ok: false, message: "Enter a task title." };
  const { date } = colomboNow();
  const shape = await taskShape(supabase, profile.id);
  const { error } = await supabase
    .from("tasks")
    .insert(buildTaskRow(shape, profile.id, clean, "normal", new Date(`${date}T18:00:00+05:30`).toISOString()));
  if (error) return { ok: false, message: failMessage("Task could not be added", error) };
  refresh();
  return { ok: true, message: "Task added." };
}

export async function updateTaskStatusAction(taskId: string, status: string): Promise<ActionResult> {
  const profile = await requireRole("staff");
  const supabase = await createClient();
  if (!TASK_STATUSES.some((s) => s.value === status)) {
    return { ok: false, message: "Invalid status." };
  }
  // "done" is stored differently in different schemas. If the database rejects
  // one value (check constraint 23514), try the next common spelling.
  const candidates = status === "done" ? ["completed", "done", "complete", "closed"] : [status];
  let lastError: { message: string; code?: string } | null = null;
  for (const value of candidates) {
    const { error } = await supabase
      .from("tasks")
      .update({ status: value })
      .eq("id", taskId)
      .eq("assigned_to", profile.id);
    if (!error) {
      refresh();
      return { ok: true, message: "Status updated." };
    }
    lastError = error;
    if (error.code !== "23514") break;
  }
  return { ok: false, message: failMessage("Status could not be updated", lastError!) };
}

export async function submitEveningReportAction(input: ReportInput): Promise<ActionResult> {
  const profile = await requireRole("staff");
  const supabase = await createClient();

  if (!DECLARATIONS.some((d) => d.value === input.declaration)) {
    return { ok: false, message: "Select your self-declaration." };
  }
  const summary = input.summary.trim().slice(0, 4000);
  const incomplete = input.incomplete.trim().slice(0, 4000);
  if (!summary && !incomplete) {
    return { ok: false, message: "List what you completed or what is still pending." };
  }
  if (incomplete && !input.incompleteReason.trim()) {
    return { ok: false, message: "Add a reason for the tasks that were not completed." };
  }
  const int = (n: number, max: number) => Math.min(Math.max(Math.trunc(Number(n) || 0), 0), max);
  const { date } = colomboNow();

  const att = await supabase
    .from("attendance")
    .select("id, check_in_at, check_out_at")
    .eq("employee_id", profile.id)
    .eq("work_date", date)
    .maybeSingle();
  if (!att.data) return { ok: false, message: "Check in first before submitting an evening report." };

  const taskResult = await supabase
    .from("tasks")
    .select("*")
    .eq("assigned_to", profile.id)
    .limit(300);
  if (taskResult.error) {
    return { ok: false, message: failMessage("Task totals could not be loaded for your report", taskResult.error) };
  }
  const allTasks = (taskResult.data ?? []) as Record<string, unknown>[];
  const dueAtOf = (task: Record<string, unknown>) => task.due_at ?? task.due_date ?? task.due_on ?? task.deadline;
  const reportTasks = allTasks.filter((task) => {
    const dueAt = dueAtOf(task);
    const taskDate = new Date(String(dueAt ?? task.created_at)).toLocaleDateString("en-CA", { timeZone: TIMEZONE });
    const completed = isDoneStatus(String(task.status ?? "todo"));
    // Match /staff/task-board: completed tasks are shown only for today;
    // open tasks due today, earlier, or without a due date are shown.
    return completed ? taskDate === date : !dueAt || taskDate <= date;
  });
  const completedCount = reportTasks.filter((task) => isDoneStatus(String(task.status ?? "todo"))).length;
  const now = Date.now();
  const isOverdue = (task: Record<string, unknown>) => {
    const dueAt = dueAtOf(task);
    return Boolean(dueAt && new Date(String(dueAt)).getTime() < now && !isDoneStatus(String(task.status ?? "todo")));
  };
  const overdueCount = reportTasks.filter(isOverdue).length;
  const inProgressCount = reportTasks.filter((task) =>
    ["in_progress", "blocked"].includes(String(task.status ?? "")) &&
    !isOverdue(task),
  ).length;
  const pendingCount = Math.max(0, reportTasks.length - completedCount - inProgressCount - overdueCount);

  const { data: reportId, error: reportError } = await supabase.rpc(
    "submit_staff_daily_report",
    {
      p_summary: summary || "",
      p_incomplete: incomplete || "",
      p_incomplete_reason: input.incompleteReason.trim().slice(0, 2000),
      p_completion: int(input.completion, 100),
      p_leads_contacted: int(input.leadsContacted, 9999),
      p_registrations: int(input.registrations, 9999),
      p_offers: int(input.offers, 9999),
      p_blockers: input.escalations.trim().slice(0, 2000),
      p_tomorrow: input.tomorrow.trim().slice(0, 2000),
      p_declaration: input.declaration,
      p_total_tasks: reportTasks.length,
      p_completed_tasks: completedCount,
      p_in_progress_tasks: inProgressCount,
      p_pending_tasks: pendingCount,
      p_overdue_tasks: overdueCount,
    },
  );
  if (reportError || !reportId) {
    return {
      ok: false,
      message: reportError?.code === "23505"
        ? "This daily report has already been submitted."
        : failMessage("Report could not be saved", reportError ?? { message: "No report was returned" }),
    };
  }

  // The report no longer closes the attendance session. Check-out is a
  // separate action, so the staff member can still press Check-out afterwards.
  refresh();
  revalidatePath("/hr/daily-work-reports");
  revalidatePath("/hr/dashboard");
  revalidatePath("/admin/daily-work-reports");
  revalidatePath("/admin/staff/activity");
  revalidatePath("/admin/staff/dashboard");
  return { ok: true, message: "Your daily work report has been submitted successfully to HR and Admin." };
}

export async function reviewDailyReportAction(
  reportId: string,
  decision: "under_review" | "reviewed" | "revision_requested",
  comment: string,
): Promise<ActionResult> {
  const reviewer = await requireAnyRole(["hr_manager", "admin"]);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(reportId)) {
    return { ok: false, message: "Invalid report." };
  }
  const cleanComment = comment.trim().slice(0, 2000);
  if (decision === "revision_requested" && !cleanComment) {
    return { ok: false, message: "Add a comment explaining the requested correction." };
  }

  const supabase = await createClient();
  const current = await supabase
    .from("staff_daily_attendance")
    .select("id, eod_status, eod_review_history")
    .eq("id", reportId)
    .maybeSingle();
  if (current.error || !current.data || !["submitted", "under_review"].includes(String(current.data.eod_status))) {
    return { ok: false, message: "This report is no longer awaiting review." };
  }

  const history = Array.isArray(current.data.eod_review_history) ? current.data.eod_review_history : [];
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("staff_daily_attendance")
    .update({
      eod_status: decision,
      eod_reviewed_by: reviewer.id,
      eod_reviewed_at: now,
      eod_review_comment: cleanComment || null,
      eod_review_history: [...history, {
        status: decision,
        reviewer_id: reviewer.id,
        reviewed_at: now,
        comment: cleanComment || null,
      }],
    })
    .eq("id", reportId)
    .in("eod_status", ["submitted", "under_review"])
    .select("id")
    .maybeSingle();
  if (error || !data) return { ok: false, message: "The report review could not be saved. Refresh and try again." };

  revalidatePath("/staff/dashboard");
  revalidatePath("/hr/daily-work-reports");
  revalidatePath("/hr/dashboard");
  revalidatePath("/admin/daily-work-reports");
  revalidatePath("/admin/staff/activity");
  revalidatePath("/admin/staff/dashboard");
  return { ok: true, message: decision === "revision_requested" ? "Correction requested." : decision === "reviewed" ? "Report marked as reviewed." : "Report moved under review." };
}