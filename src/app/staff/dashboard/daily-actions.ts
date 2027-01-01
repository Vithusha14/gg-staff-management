"use server";

import { revalidatePath } from "next/cache";
import { requireAnyRole, requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { loadVisibleTasks } from "@/lib/tasks/visible-tasks";
import { notifyTaskParticipants } from "@/lib/tasks/notify";
import { buildDailyReportPdf } from "@/lib/staff-daily/pdf";
import {
  DECLARATIONS,
  FOCUS_AREAS,
  LATE_AFTER,
  MOOD_OPTIONS,
  TASK_PRIORITIES,
  TASK_STATUSES,
  TIMEZONE,
  WORK_MODES,
  isDoneStatus,
  isPendingStatus,
  leadName,
  leadStage,
  moodScore,
  type ActionResult,
} from "./daily-config";

type Supabase = Awaited<ReturnType<typeof createClient>>;

type CheckInOnlyInput = {
  workMode: string;
  moodLabel: string;
  focus: string;
  latitude: number | null;
  longitude: number | null;
};

type BuildTodoInput = {
  focusAreas: string[];
  studentIds: string[];
  extraNames: string[];
  customTasks: Array<{
    title: string;
    description?: string;
    category?: string;
    priority?: string;
    dueAt?: string | null;
    notes?: string;
  }>;
};

type ReportInput = {
  summary: string;
  incomplete: string;
  incompleteReason: string;
  achievements: string;
  completion: number;
  leadsContacted: number;
  registrations: number;
  offers: number;
  escalations: string;
  tomorrow: string;
  declaration: string;
  generatePdf?: boolean;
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
  revalidatePath("/hr/daily-work-reports");
  revalidatePath("/admin/daily-work-reports");
}

async function ensureAttendance(supabase: Supabase, userId: string, date: string) {
  const existing = await supabase
    .from("attendance")
    .select("id, check_in_at")
    .eq("employee_id", userId)
    .eq("work_date", date)
    .maybeSingle();
  if (existing.data) {
    return {
      ok: true as const,
      id: String(existing.data.id),
      checkInAt: String(existing.data.check_in_at),
      existed: true,
    };
  }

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
    const again = await supabase
      .from("attendance")
      .select("id, check_in_at")
      .eq("employee_id", userId)
      .eq("work_date", date)
      .maybeSingle();
    if (again.data) {
      return {
        ok: true as const,
        id: String(again.data.id),
        checkInAt: String(again.data.check_in_at),
        existed: true,
      };
    }
  }
  if (res.error || !res.data) {
    return { ok: false as const, error: res.error ?? { message: "No row returned" } };
  }
  return {
    ok: true as const,
    id: String(res.data.id),
    checkInAt: String(res.data.check_in_at),
    existed: false,
  };
}

type TaskShape = {
  dueKey: string;
  hasCreatedBy: boolean;
  hasDescription: boolean;
  hasCategory: boolean;
  hasWorkDate: boolean;
  hasSortOrder: boolean;
  hasProgressNotes: boolean;
  hasAttendanceId: boolean;
};

async function taskShape(supabase: Supabase, userId: string): Promise<TaskShape> {
  const { data } = await supabase.from("tasks").select("*").eq("assigned_to", userId).limit(1);
  const keys = new Set(Object.keys((data?.[0] as Record<string, unknown> | undefined) ?? {}));
  const known = keys.size > 0;
  return {
    dueKey: ["due_at", "due_date", "due_on", "deadline"].find((k) => keys.has(k)) ?? "due_at",
    hasCreatedBy: known ? keys.has("created_by") : true,
    hasDescription: known ? keys.has("description") : true,
    hasCategory: known ? keys.has("category") : true,
    hasWorkDate: known ? keys.has("work_date") : true,
    hasSortOrder: known ? keys.has("sort_order") : true,
    hasProgressNotes: known ? keys.has("progress_notes") : true,
    hasAttendanceId: known ? keys.has("attendance_id") : true,
  };
}

/**
 * Insert task rows, dropping any column the live table does not have yet
 * (e.g. `attendance_id` before its migration is applied) and retrying.
 */
async function insertTaskRows(supabase: Supabase, rows: Record<string, unknown>[]) {
  let current = rows;
  let result = await supabase.from("tasks").insert(current);
  for (let attempt = 0; attempt < 8 && result.error; attempt += 1) {
    const missing = /Could not find the '([a-z_]+)' column/i.exec(result.error.message)?.[1];
    if (!missing || !current.some((row) => missing in row)) break;
    current = current.map((row) => {
      const { [missing]: _dropped, ...rest } = row;
      return rest;
    });
    result = await supabase.from("tasks").insert(current);
  }
  return result;
}

function buildTaskRow(
  shape: TaskShape,
  userId: string,
  opts: {
    title: string;
    priority: string;
    due: string;
    workDate: string;
    description?: string;
    category?: string;
    sortOrder?: number;
    progressNotes?: string;
    attendanceId?: string | null;
  },
): Record<string, unknown> {
  const row: Record<string, unknown> = {
    title: opts.title,
    priority: opts.priority,
    status: "todo",
    assigned_to: userId,
    [shape.dueKey]: opts.due,
  };
  if (shape.hasCreatedBy) row.created_by = userId;
  if (shape.hasDescription && opts.description) row.description = opts.description;
  if (shape.hasCategory && opts.category) row.category = opts.category;
  if (shape.hasWorkDate) row.work_date = opts.workDate;
  if (shape.hasSortOrder) row.sort_order = opts.sortOrder ?? 0;
  if (shape.hasProgressNotes && opts.progressNotes) row.progress_notes = opts.progressNotes;
  if (shape.hasAttendanceId && opts.attendanceId) row.attendance_id = opts.attendanceId;
  return row;
}

function todayTasksFilter(tasks: Record<string, unknown>[], date: string, dueKey: string) {
  return tasks.filter((task) => {
    const dueAt = task[dueKey] ?? task.due_at ?? task.due_date ?? task.due_on ?? task.deadline;
    const workDate = task.work_date ? String(task.work_date).slice(0, 10) : null;
    const taskDate = workDate
      ?? new Date(String(dueAt ?? task.created_at)).toLocaleDateString("en-CA", { timeZone: TIMEZONE });
    const completed = isDoneStatus(String(task.status ?? "todo"));
    return completed ? taskDate === date : !dueAt || taskDate <= date;
  });
}

export async function loadLeadActivitySummary(userId: string, workDate: string) {
  const supabase = await createClient();
  const dayStart = `${workDate}T00:00:00+05:30`;
  const dayEnd = `${workDate}T23:59:59.999+05:30`;

  const [leadsRes, followupsRes] = await Promise.all([
    supabase.from("leads").select("*").eq("assigned_to", userId).limit(500),
    supabase
      .from("lead_followups")
      .select("id, lead_id, created_at, next_followup_at")
      .eq("created_by", userId)
      .gte("created_at", dayStart)
      .lte("created_at", dayEnd)
      .limit(500),
  ]);

  const leads = (leadsRes.data ?? []) as Record<string, unknown>[];
  const followups = (followupsRes.data ?? []) as Record<string, unknown>[];

  const contactedStatuses = new Set(["contacted", "qualified", "converted"]);
  const closedStatuses = new Set(["converted", "unqualified"]);
  const contacted = leads.filter((l) => contactedStatuses.has(String(l.status ?? "").toLowerCase())).length;
  const completed = leads.filter((l) => closedStatuses.has(String(l.status ?? "").toLowerCase())).length;
  const pending = Math.max(0, leads.length - completed);

  const remainingFollowups = await supabase
    .from("lead_followups")
    .select("id", { count: "exact", head: true })
    .not("next_followup_at", "is", null)
    .gte("next_followup_at", dayStart);

  // Remaining follow-ups for assigned leads only (best-effort via lead join in app when needed)
  void remainingFollowups;

  const openFollowups = leads.length
    ? await supabase
        .from("lead_followups")
        .select("id", { count: "exact", head: true })
        .in(
          "lead_id",
          leads.map((l) => String(l.id)),
        )
        .not("next_followup_at", "is", null)
        .gte("next_followup_at", new Date().toISOString())
    : { count: 0, error: null };

  return {
    totalHandled: leads.length,
    contacted: Math.max(contacted, followups.length > 0 ? followups.length : contacted),
    completed,
    pending,
    followupsCompleted: followups.length,
    followupsRemaining: openFollowups.count ?? 0,
    importantUpdates: followups.slice(0, 8).map((f) => String(f.id)),
  };
}

/** Step 1: check-in with location + mood only. */
export async function checkInOnlyAction(input: CheckInOnlyInput): Promise<ActionResult> {
  const profile = await requireAnyRole(["staff", "hr_manager"]);
  const supabase = await createClient();

  if (!WORK_MODES.some((m) => m.value === input.workMode)) {
    return { ok: false, message: "Select a valid work location." };
  }
  if (!MOOD_OPTIONS.some((m) => m.value === input.moodLabel)) {
    return { ok: false, message: "Select how you are feeling today." };
  }

  const { date } = colomboNow();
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
    return { ok: false, message: failMessage("Today's attendance could not be checked", details.error) };
  }

  const att = await ensureAttendance(supabase, profile.id, date);
  if (!att.ok) return { ok: false, message: failMessage("Check-in could not be saved", att.error) };

  const recordedClock = clockOf(att.checkInAt);
  if (!details.data) {
    // Only use columns that exist before optional migrations (no mood_label / attendance_id).
    const inserted = await supabase.from("staff_daily_attendance").insert({
      user_id: profile.id,
      work_date: date,
      check_in_at: att.checkInAt,
      work_mode: input.workMode,
      mood: moodScore(input.moodLabel),
      focus: input.focus.trim().slice(0, 200) || null,
      is_late: recordedClock > LATE_AFTER,
      latitude: input.latitude,
      longitude: input.longitude,
    });
    if (inserted.error) {
      return { ok: false, message: failMessage("Your check-in could not be saved", inserted.error) };
    }
  }

  refresh();
  return {
    ok: true,
    message: att.existed
      ? `Already checked in at ${recordedClock}. Build your to-do list next.`
      : `Welcome back! Checked in at ${recordedClock}.`,
  };
}

/** Legacy combined check-in + plan (kept for older UI paths). */
export async function checkInAction(input: CheckInOnlyInput & BuildTodoInput): Promise<ActionResult> {
  const first = await checkInOnlyAction(input);
  if (!first.ok) return first;
  if (
    input.focusAreas.length === 0 &&
    input.studentIds.length === 0 &&
    input.extraNames.length === 0 &&
    (input.customTasks?.length ?? 0) === 0
  ) {
    return first;
  }
  return buildTodoListAction({
    focusAreas: input.focusAreas,
    studentIds: input.studentIds,
    extraNames: input.extraNames,
    customTasks: input.customTasks ?? [],
  });
}

/** Step 2: build today's task list (idempotent). */
export async function buildTodoListAction(input: BuildTodoInput): Promise<ActionResult> {
  const profile = await requireAnyRole(["staff", "hr_manager"]);
  const supabase = await createClient();
  const { date } = colomboNow();

  const att = await supabase
    .from("attendance")
    .select("id, check_in_at, check_out_at")
    .eq("employee_id", profile.id)
    .eq("work_date", date)
    .maybeSingle();
  if (!att.data) return { ok: false, message: "Check in first before building your to-do list." };
  if (att.data.check_out_at) {
    return { ok: false, message: "You have already checked out for today." };
  }

  const dueDate = input.customTasks[0]?.dueAt
    ? new Date(input.customTasks[0].dueAt).toISOString()
    : new Date().toISOString();
  const shape = await taskShape(supabase, profile.id);
  const titles = new Set<string>();
  const rows: Record<string, unknown>[] = [];
  let sort = 0;

  const addTask = (
    title: string,
    priority = "normal",
    opts?: { description?: string; category?: string; due?: string; notes?: string },
  ) => {
    const clean = title.trim().slice(0, 160);
    if (!clean || titles.has(clean.toLowerCase())) return;
    titles.add(clean.toLowerCase());
    rows.push(
      buildTaskRow(shape, profile.id, {
        title: clean,
        priority: TASK_PRIORITIES.some((p) => p.value === priority) ? priority : "normal",
        due: opts?.due ?? dueDate,
        workDate: date,
        description: opts?.description ?? "Generated from your morning plan.",
        category: opts?.category,
        sortOrder: sort++,
        progressNotes: opts?.notes,
        attendanceId: String(att.data!.id),
      }),
    );
  };

  const { data: myLeads } = await supabase.from("leads").select("*").eq("assigned_to", profile.id).limit(200);
  const leadRows = (myLeads ?? []) as Record<string, unknown>[];

  for (const area of FOCUS_AREAS.filter((a) => input.focusAreas.includes(a.key))) {
    if (area.stages.length === 0) {
      addTask(area.taskPrefix, "normal", { category: area.key });
      continue;
    }
    const matches = leadRows
      .filter((l) => {
        const st = leadStage(l);
        return st && (area.stages as readonly string[]).includes(st);
      })
      .slice(0, 25);
    if (matches.length === 0) addTask(`${area.label}: review pending items`, "normal", { category: area.key });
    else matches.forEach((l) => addTask(`${area.taskPrefix}: ${leadName(l)}`, "normal", { category: area.key }));
  }

  const wanted = new Set(input.studentIds.slice(0, 50));
  leadRows
    .filter((l) => wanted.has(String(l.id)))
    .forEach((l) => addTask(`Follow up: ${leadName(l)}`, "high", { category: "student_followup" }));
  input.extraNames.slice(0, 50).forEach((n) =>
    addTask(`Follow up: ${n}`, "normal", { category: "student_followup" }),
  );

  for (const custom of input.customTasks.slice(0, 40)) {
    addTask(custom.title, custom.priority ?? "normal", {
      description: custom.description,
      category: custom.category ?? "custom",
      due: custom.dueAt ? new Date(custom.dueAt).toISOString() : dueDate,
      notes: custom.notes,
    });
  }

  if (!rows.length) {
    return { ok: false, message: "Select at least one focus area, student, or custom task." };
  }

  const existingTasks = await supabase.from("tasks").select("*").eq("assigned_to", profile.id).limit(400);
  if (existingTasks.error) {
    return { ok: false, message: failMessage("Today's task list could not be checked", existingTasks.error) };
  }
  const existingToday = new Set(
    ((existingTasks.data ?? []) as Record<string, unknown>[])
      .filter((task) => {
        const workDate = task.work_date ? String(task.work_date).slice(0, 10) : null;
        const due = String(task[shape.dueKey] ?? "").slice(0, 10);
        return workDate === date || due === date;
      })
      .map((task) => String(task.title ?? "").trim().toLocaleLowerCase()),
  );
  const missingRows = rows.filter((row) => !existingToday.has(String(row.title).toLocaleLowerCase()));
  if (missingRows.length) {
    const tasks = await insertTaskRows(supabase, missingRows.slice(0, 80));
    if (tasks.error) {
      return { ok: false, message: failMessage("Tasks could not be generated", tasks.error) };
    }
  }

  refresh();
  return {
    ok: true,
    message: missingRows.length
      ? `${Math.min(missingRows.length, 80)} tasks added to your board.`
      : "Today's task board is already up to date. No duplicates were created.",
  };
}

export async function quickAddTaskAction(
  title: string,
  opts?: { priority?: string; description?: string; category?: string },
): Promise<ActionResult> {
  const profile = await requireAnyRole(["staff", "hr_manager"]);
  const supabase = await createClient();
  const clean = title.trim().slice(0, 160);
  if (!clean) return { ok: false, message: "Enter a task title." };
  const { date } = colomboNow();
  const shape = await taskShape(supabase, profile.id);
  const att = await supabase
    .from("attendance")
    .select("id")
    .eq("employee_id", profile.id)
    .eq("work_date", date)
    .maybeSingle();

  const { error } = await insertTaskRows(supabase, [
    buildTaskRow(shape, profile.id, {
      title: clean,
      priority: opts?.priority && TASK_PRIORITIES.some((p) => p.value === opts.priority) ? opts.priority : "normal",
      due: new Date().toISOString(),
      workDate: date,
      description: opts?.description,
      category: opts?.category ?? "custom",
      attendanceId: att.data ? String(att.data.id) : null,
    }),
  ]);
  if (error) return { ok: false, message: failMessage("Task could not be added", error) };
  refresh();
  return { ok: true, message: "Task added." };
}

export async function updateTaskStatusAction(taskId: string, status: string): Promise<ActionResult> {
  const profile = await requireAnyRole(["staff", "hr_manager"]);
  const supabase = await createClient();
  if (!TASK_STATUSES.some((s) => s.value === status) && status !== "done") {
    return { ok: false, message: "Invalid status." };
  }
  const normalized = status === "done" ? "completed" : status;
  const candidates =
    normalized === "completed"
      ? ["completed", "done", "complete", "closed"]
      : normalized === "todo"
        ? ["todo", "pending"]
        : [normalized];

  let lastError: { message: string; code?: string } | null = null;
  for (const value of candidates) {
    const patch: Record<string, unknown> = { status: value };
    if (["completed", "done", "complete", "closed"].includes(value)) {
      patch.completed_at = new Date().toISOString();
      patch.progress_percent = 100;
    } else {
      patch.completed_at = null;
    }
    const { data, error } = await supabase.from("tasks").update(patch).eq("id", taskId).select("id, title");
    if (!error) {
      const notified = data?.length
        ? await notifyTaskParticipants(
            supabase,
            profile.id,
            taskId,
            "task_update",
            normalized === "completed" ? "Task completed" : "Task status changed",
            `${profile.fullName || "A staff member"} updated “${String(data[0].title ?? "Task")}" to ${normalized.replace(/_/g, " ")}.`,
          )
        : true;
      refresh();
      return {
        ok: true,
        message: notified ? "Status updated." : "Status updated, but some staff notifications could not be sent.",
      };
    }
    lastError = error;
    if (error.code !== "23514" && error.code !== "PGRST204") break;
  }
  return { ok: false, message: failMessage("Status could not be updated", lastError!) };
}

export async function updateTaskDetailsAction(
  taskId: string,
  input: {
    title?: string;
    description?: string;
    priority?: string;
    status?: string;
    progressNotes?: string;
    dueAt?: string | null;
  },
): Promise<ActionResult> {
  const profile = await requireAnyRole(["staff", "hr_manager"]);
  const supabase = await createClient();
  const patch: Record<string, unknown> = {};
  if (input.title !== undefined) {
    const title = input.title.trim().slice(0, 160);
    if (!title) return { ok: false, message: "Task title is required." };
    patch.title = title;
  }
  if (input.description !== undefined) patch.description = input.description.trim().slice(0, 4000) || null;
  if (input.priority !== undefined) {
    if (!TASK_PRIORITIES.some((p) => p.value === input.priority)) {
      return { ok: false, message: "Invalid priority." };
    }
    patch.priority = input.priority;
  }
  if (input.progressNotes !== undefined) {
    patch.progress_notes = input.progressNotes.trim().slice(0, 4000) || null;
  }
  if (input.dueAt !== undefined) patch.due_at = input.dueAt;
  let statusWarning = false;
  if (input.status !== undefined) {
    const statusRes = await updateTaskStatusAction(taskId, input.status);
    if (!statusRes.ok) return statusRes;
    statusWarning = statusRes.message.includes("notifications could not be sent");
  }
  if (Object.keys(patch).length) {
    const { data, error } = await supabase.from("tasks").update(patch).eq("id", taskId).select("id, title");
    if (error) return { ok: false, message: failMessage("Task could not be updated", error) };
    if (!data?.length) return { ok: false, message: "This task cannot be updated." };
    if (input.status === undefined) {
      const notified = await notifyTaskParticipants(
        supabase,
        profile.id,
        taskId,
        "task_update",
        "Task updated",
        `${profile.fullName || "A staff member"} updated “${String(data[0].title ?? "Task")}".`,
      );
      statusWarning ||= !notified;
    }
  }
  refresh();
  return {
    ok: true,
    message: statusWarning
      ? "Task updated, but some staff notifications could not be sent."
      : "Task updated.",
  };
}

export async function submitEveningReportAction(input: ReportInput): Promise<ActionResult> {
  const profile = await requireAnyRole(["staff", "hr_manager"]);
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
  const { date, now } = colomboNow();

  const att = await supabase
    .from("attendance")
    .select("id, check_in_at, check_out_at")
    .eq("employee_id", profile.id)
    .eq("work_date", date)
    .maybeSingle();
  if (!att.data) return { ok: false, message: "Check in first before submitting an evening report." };

  let details = await supabase
    .from("staff_daily_attendance")
    .select("id, work_mode, mood, eod_status")
    .eq("user_id", profile.id)
    .eq("work_date", date)
    .maybeSingle();

  // Older check-ins / attendance-only flows may have `attendance` without a
  // morning plan row. Create a minimal plan so the report can still submit.
  if (!details.data && !details.error) {
    const seed = await supabase
      .from("staff_daily_attendance")
      .insert({
        user_id: profile.id,
        work_date: date,
        check_in_at: att.data.check_in_at,
        work_mode: "office",
        mood: 3,
        is_late: false,
      })
      .select("id, work_mode, mood, eod_status")
      .maybeSingle();

    if (seed.error || !seed.data) {
      return {
        ok: false,
        message: failMessage(
          "Your morning check-in plan could not be created for this report",
          seed.error ?? { message: "No plan row" },
        ),
      };
    }
    details = seed;
  }

  if (details.error || !details.data) {
    return {
      ok: false,
      message: failMessage(
        "Your morning check-in plan could not be loaded",
        details.error ?? { message: "No plan row" },
      ),
    };
  }
  if (["submitted", "under_review", "reviewed"].includes(String(details.data.eod_status))) {
    return { ok: false, message: "This daily report has already been submitted." };
  }

  const taskResult = await loadVisibleTasks(supabase, profile.id, "*", 400);
  if (taskResult.error) {
    return { ok: false, message: failMessage("Task totals could not be loaded for your report", taskResult.error) };
  }
  const allTasks = taskResult.data;
  const reportTasks = todayTasksFilter(allTasks, date, "due_at");
  const completedTasks = reportTasks.filter((task) => isDoneStatus(String(task.status ?? "todo")));
  const blockedTasks = reportTasks.filter((task) => String(task.status ?? "") === "blocked");
  const inProgressTasks = reportTasks.filter((task) => String(task.status ?? "") === "in_progress");
  const pendingTasks = reportTasks.filter((task) => isPendingStatus(String(task.status ?? "todo")));
  const completedCount = completedTasks.length;
  const blockedCount = blockedTasks.length;
  const inProgressCount = inProgressTasks.length;
  const pendingCount = Math.max(0, reportTasks.length - completedCount - inProgressCount - blockedCount);
  const overdueCount = reportTasks.filter((task) => {
    const dueAt = task.due_at ?? task.due_date;
    return Boolean(dueAt && new Date(String(dueAt)).getTime() < now.getTime() && !isDoneStatus(String(task.status ?? "todo")));
  }).length;
  const completionPct = reportTasks.length
    ? Math.round((completedCount / reportTasks.length) * 100)
    : int(input.completion, 100);

  const leadSummary = await loadLeadActivitySummary(profile.id, date);
  const locationLabel =
    WORK_MODES.find((m) => m.value === details.data!.work_mode)?.label ?? String(details.data!.work_mode ?? "-");
  const moodLabel =
    MOOD_OPTIONS.find((m) => m.score === Number(details.data!.mood))?.label || "Normal";

  const reportData = {
    attendance: {
      location: locationLabel,
      mood: moodLabel,
      check_in_at: att.data.check_in_at,
      check_out_at: att.data.check_out_at,
    },
    task_summary: {
      total: reportTasks.length,
      completed: completedCount,
      pending: pendingCount,
      in_progress: inProgressCount,
      blocked: blockedCount,
      overdue: overdueCount,
      completion_percentage: completionPct,
    },
    completed_tasks: completedTasks.map((t) => String(t.title ?? "")),
    pending_tasks: [...pendingTasks, ...inProgressTasks, ...blockedTasks].map((t) => String(t.title ?? "")),
    lead_summary: {
      total_handled: leadSummary.totalHandled,
      contacted: Math.max(leadSummary.contacted, int(input.leadsContacted, 9999)),
      completed: leadSummary.completed,
      pending: leadSummary.pending,
      followups_completed: leadSummary.followupsCompleted,
      followups_remaining: leadSummary.followupsRemaining,
    },
    achievements: input.achievements.trim(),
    challenges: input.escalations.trim(),
    additional_notes: input.incompleteReason.trim(),
    next_day_plan: input.tomorrow.trim(),
    snapshot_at: now.toISOString(),
  };

  let pdfPath: string | null = null;
  if (input.generatePdf !== false) {
    try {
      const pdfBytes = await buildDailyReportPdf({
        staffName: profile.fullName,
        staffId: profile.id,
        workDate: date,
        checkInAt: clockOf(String(att.data.check_in_at)),
        checkOutAt: att.data.check_out_at ? clockOf(String(att.data.check_out_at)) : null,
        location: locationLabel,
        mood: moodLabel,
        taskSummary: {
          total: reportTasks.length,
          completed: completedCount,
          pending: pendingCount,
          inProgress: inProgressCount,
          blocked: blockedCount,
          completionPercentage: completionPct,
        },
        completedTasks: reportData.completed_tasks,
        pendingTasks: reportData.pending_tasks,
        leadSummary: {
          totalHandled: leadSummary.totalHandled,
          contacted: reportData.lead_summary.contacted,
          completed: leadSummary.completed,
          pending: leadSummary.pending,
          followupsCompleted: leadSummary.followupsCompleted,
          followupsRemaining: leadSummary.followupsRemaining,
        },
        achievements: input.achievements.trim() || "-",
        challenges: input.escalations.trim() || "-",
        additionalNotes: input.incompleteReason.trim() || "-",
        nextDayPlan: input.tomorrow.trim() || "-",
        submittedAt: now.toLocaleString("en-GB", { timeZone: TIMEZONE }),
      });

      const path = `${profile.id}/${details.data.id}/${details.data.id}.pdf`;
      const upload = await supabase.storage.from("daily-work-report-pdfs").upload(path, pdfBytes, {
        contentType: "application/pdf",
        upsert: true,
      });
      if (!upload.error) pdfPath = path;
      else console.error("[staff daily] pdf upload:", upload.error.message);
    } catch (err) {
      console.error("[staff daily] pdf generation failed:", err);
    }
  }

  // Prefer the pre-migration RPC signature so submit works without the new columns.
  const legacyRpcArgs: Record<string, unknown> = {
    p_summary: summary || "",
    p_incomplete: incomplete || "",
    p_incomplete_reason: input.incompleteReason.trim().slice(0, 2000),
    p_completion: completionPct,
    p_leads_contacted: Math.max(leadSummary.contacted, int(input.leadsContacted, 9999)),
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
  };

  let { data: reportId, error: reportError } = await supabase.rpc("submit_staff_daily_report", {
    ...legacyRpcArgs,
    p_achievements: input.achievements.trim().slice(0, 4000) || null,
    p_report_data: reportData,
    p_pdf_path: pdfPath,
  });

  if (reportError) {
    const retry = await supabase.rpc("submit_staff_daily_report", legacyRpcArgs);
    reportId = retry.data;
    reportError = retry.error;
  }

  if (reportError || !reportId) {
    return {
      ok: false,
      message:
        reportError?.code === "23505"
          ? "This daily report has already been submitted."
          : failMessage("Report could not be saved", reportError ?? { message: "No report was returned" }),
    };
  }

  refresh();
  return {
    ok: true,
    message: "Your daily work report has been submitted successfully to HR and Admin.",
    reportId: String(reportId),
  };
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
  const reviewedAt = new Date().toISOString();
  const { data, error } = await supabase
    .from("staff_daily_attendance")
    .update({
      eod_status: decision,
      eod_reviewed_by: reviewer.id,
      eod_reviewed_at: reviewedAt,
      eod_review_comment: cleanComment || null,
      eod_review_history: [
        ...history,
        {
          status: decision,
          reviewer_id: reviewer.id,
          reviewed_at: reviewedAt,
          comment: cleanComment || null,
        },
      ],
    })
    .eq("id", reportId)
    .in("eod_status", ["submitted", "under_review"])
    .select("id")
    .maybeSingle();
  if (error || !data) return { ok: false, message: "The report review could not be saved. Refresh and try again." };

  refresh();
  return {
    ok: true,
    message:
      decision === "revision_requested"
        ? "Correction requested."
        : decision === "reviewed"
          ? "Report marked as reviewed."
          : "Report moved under review.",
  };
}
