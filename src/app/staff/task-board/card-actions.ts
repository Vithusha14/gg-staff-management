"use server";

import { requireAnyRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { loadTaskCard, type StaffDirectoryPerson, type TaskCardPayload } from "@/lib/tasks/card-data";
import { notifyTaskEvent, taskParticipantIds } from "@/lib/tasks/notify";

export type {
  StaffDirectoryPerson,
  TaskAttachment,
  TaskCardPayload,
  TaskChecklistItem,
  TaskComment,
  TaskCommentFile,
  TaskMember,
} from "@/lib/tasks/card-data";

type Result = { ok: true; message: string; id?: string } | { ok: false; message: string };

const BUCKET = "task-attachments";
const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "video/mp4",
  "video/webm",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
]);

function setupMessage() {
  return "Task collaboration extras need supabase/scripts/task_comment_media_likes.sql in the Supabase SQL editor.";
}

async function actor() {
  return requireAnyRole(["staff", "hr_manager", "admin"]);
}

function slugName(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9._-]/g, "") || "staff";
}

export async function loadTaskDirectoryAction(): Promise<StaffDirectoryPerson[]> {
  await actor();
  const supabase = await createClient();
  return [...(await directoryMap(supabase)).values()];
}

async function directoryMap(
  supabase: Awaited<ReturnType<typeof createClient>>,
): Promise<Map<string, StaffDirectoryPerson>> {
  const { data } = await supabase.rpc("list_task_staff_directory");
  const map = new Map<string, StaffDirectoryPerson>();
  for (const row of (data ?? []) as {
    id: string;
    full_name: string | null;
    username?: string | null;
    job_title: string | null;
    department: string | null;
  }[]) {
    const fullName = row.full_name?.trim() || "Staff";
    map.set(row.id, {
      id: row.id,
      fullName,
      username: (row.username ?? "").trim() || slugName(fullName),
      jobTitle: row.job_title,
      department: row.department,
    });
  }
  return map;
}

async function notify(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  taskId: string,
  type: string,
  title: string,
  body: string,
) {
  await notifyTaskEvent(supabase, userId, taskId, type, title, body);
}

async function participantIds(
  supabase: Awaited<ReturnType<typeof createClient>>,
  taskId: string,
): Promise<string[]> {
  return taskParticipantIds(supabase, taskId);
}

function mentionedPeople(body: string, directory: StaffDirectoryPerson[]): StaffDirectoryPerson[] {
  const found = new Map<string, StaffDirectoryPerson>();
  const lower = body.toLowerCase();
  for (const person of directory) {
    const username = person.username.trim().toLowerCase();
    const name = person.fullName.trim().toLowerCase();
    if (username && new RegExp(`@${username.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z0-9._-])`, "i").test(body)) {
      found.set(person.id, person);
    } else if (name && lower.includes(`@${name}`)) {
      found.set(person.id, person);
    }
  }
  return [...found.values()];
}

async function saveUpload(
  supabase: Awaited<ReturnType<typeof createClient>>,
  taskId: string,
  userId: string,
  file: File,
  commentId?: string,
): Promise<Result> {
  if (file.size > MAX_BYTES) return { ok: false, message: "Files must be 10 MB or smaller." };
  if (file.type && !ALLOWED_MIME.has(file.type)) return { ok: false, message: "That file type is not allowed." };
  const safeName = file.name.replace(/[^\w.\- ()]/g, "_").slice(0, 120) || "attachment";
  const path = `${taskId}/${crypto.randomUUID()}-${safeName}`;
  const upload = await supabase.storage.from(BUCKET).upload(path, file, {
    contentType: file.type || "application/octet-stream",
    upsert: false,
  });
  if (upload.error) {
    if (/bucket|not found|row-level|mime/i.test(upload.error.message)) return { ok: false, message: setupMessage() };
    return { ok: false, message: "File could not be uploaded." };
  }
  const row: Record<string, unknown> = {
    task_id: taskId,
    file_name: file.name.slice(0, 180),
    file_path: path,
    file_mime: file.type || null,
    file_size: file.size,
    uploaded_by: userId,
  };
  if (commentId) row.comment_id = commentId;
  const { data, error } = await supabase.from("task_attachments").insert(row).select("id").single();
  if (error) {
    await supabase.storage.from(BUCKET).remove([path]);
    if (/comment_id|schema cache/i.test(error.message)) return { ok: false, message: setupMessage() };
    return { ok: false, message: "File could not be saved." };
  }
  return { ok: true, message: "File attached.", id: String(data.id) };
}

export async function loadTaskCardAction(taskId: string): Promise<TaskCardPayload> {
  const profile = await actor();
  const supabase = await createClient();
  return loadTaskCard(supabase, taskId, profile.id);
}

export async function addTaskMemberAction(taskId: string, userId: string): Promise<Result> {
  const profile = await actor();
  const supabase = await createClient();
  const { data: task } = await supabase.from("tasks").select("id, title").eq("id", taskId).maybeSingle();
  if (!task) return { ok: false, message: "This task is not available." };

  const { error } = await supabase.from("task_members").insert({
    task_id: taskId,
    user_id: userId,
    added_by: profile.id,
  });
  if (error) {
    if (error.code === "23505") return { ok: true, message: "Already on this card." };
    if (/task_members|schema cache/i.test(error.message)) return { ok: false, message: setupMessage() };
    return { ok: false, message: "Could not add that staff member." };
  }

  await notify(
    supabase,
    userId,
    taskId,
    "task_assigned",
    "You were added to a task",
    `${profile.fullName} added you to “${task.title}”. Open My Tasks to work on it.`,
  );
  return { ok: true, message: "Staff member added." };
}

export async function removeTaskMemberAction(taskId: string, userId: string): Promise<Result> {
  await actor();
  const supabase = await createClient();
  const { error } = await supabase.from("task_members").delete().eq("task_id", taskId).eq("user_id", userId);
  if (error) return { ok: false, message: "Could not remove that staff member." };
  return { ok: true, message: "Staff member removed." };
}

export async function addTaskCommentAction(formData: FormData): Promise<Result> {
  const profile = await actor();
  const supabase = await createClient();
  const taskId = String(formData.get("taskId") ?? "");
  const clean = String(formData.get("body") ?? "").trim().slice(0, 4000);
  const files = formData.getAll("files").filter((item): item is File => item instanceof File && item.size > 0);
  if (!taskId) return { ok: false, message: "Missing task." };
  if (!clean && files.length === 0) return { ok: false, message: "Write a comment or attach a file." };

  const { data: task } = await supabase.from("tasks").select("id, title").eq("id", taskId).maybeSingle();
  if (!task) return { ok: false, message: "This task is not available." };

  const { data: inserted, error } = await supabase
    .from("task_comments")
    .insert({
      task_id: taskId,
      author_id: profile.id,
      body: clean,
    })
    .select("id")
    .single();
  if (error || !inserted) {
    if (error && /task_comments|schema cache|body_len/i.test(error.message)) return { ok: false, message: setupMessage() };
    return { ok: false, message: "Comment could not be saved." };
  }

  for (const file of files.slice(0, 6)) {
    const uploaded = await saveUpload(supabase, taskId, profile.id, file, String(inserted.id));
    if (!uploaded.ok) return uploaded;
  }

  const mentioned = clean.includes("@")
    ? mentionedPeople(clean, [...(await directoryMap(supabase)).values()])
    : [];
  const mentionResults = await Promise.all(
    mentioned.map(async (person) => {
      const { error: memberError } = await supabase.from("task_members").insert({
        task_id: taskId,
        user_id: person.id,
        added_by: profile.id,
      });
      if (memberError && memberError.code !== "23505") return false;
      await notify(
        supabase,
        person.id,
        taskId,
        "task_mention",
        "You were mentioned on a task",
        `${profile.fullName} mentioned you on “${task.title}”.`,
      );
      return true;
    }),
  );

  const people = await participantIds(supabase, taskId);
  const commentResults = await Promise.all(
    people
      .filter((id) => !mentioned.some((person) => person.id === id))
      .map((id) =>
        notify(
          supabase,
          id,
          taskId,
          "task_comment",
          "New comment on a task",
          `${profile.fullName} commented on “${task.title}”.`,
        ),
      ),
  );

  const notificationsSent = [...mentionResults, ...commentResults].every(Boolean);
  return {
    ok: true,
    message: notificationsSent
      ? "Comment added."
      : "Comment added, but some staff notifications could not be sent.",
    id: String(inserted.id),
  };
}

export async function updateTaskCommentAction(commentId: string, body: string): Promise<Result> {
  const profile = await actor();
  const supabase = await createClient();
  const clean = body.trim().slice(0, 4000);
  const { data: comment } = await supabase
    .from("task_comments")
    .select("task_id")
    .eq("id", commentId)
    .eq("author_id", profile.id)
    .maybeSingle();
  if (!comment) return { ok: false, message: "Comment could not be found." };
  const { data: task } = await supabase.from("tasks").select("title").eq("id", comment.task_id).maybeSingle();
  const { error } = await supabase
    .from("task_comments")
    .update({ body: clean, edited_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("id", commentId)
    .eq("author_id", profile.id);
  if (error) return { ok: false, message: "Comment could not be updated." };

  const people = clean.includes("@")
    ? mentionedPeople(clean, [...(await directoryMap(supabase)).values()])
    : [];
  const mentionResults = await Promise.all(
    people.map(async (person) => {
      const { error: memberError } = await supabase.from("task_members").insert({
        task_id: comment.task_id,
        user_id: person.id,
        added_by: profile.id,
      });
      if (memberError && memberError.code !== "23505") return false;
      return notify(
        supabase,
        person.id,
        String(comment.task_id),
        "task_mention",
        "You were mentioned on a task",
        `${profile.fullName} mentioned you on “${task?.title ?? "a task"}”.`,
      );
    }),
  );
  const recipients = await participantIds(supabase, String(comment.task_id));
  const updateResults = await Promise.all(
    recipients
      .filter((id) => id !== profile.id && !people.some((person) => person.id === id))
      .map((id) =>
        notify(
          supabase,
          id,
          String(comment.task_id),
          "task_comment",
          "Task comment updated",
          `${profile.fullName} edited a comment on “${task?.title ?? "a task"}”.`,
        ),
      ),
  );
  const notificationsSent = [...mentionResults, ...updateResults].every(Boolean);
  return {
    ok: true,
    message: notificationsSent ? "Comment updated." : "Comment updated, but some staff notifications could not be sent.",
  };
}

export async function deleteTaskCommentAction(commentId: string): Promise<Result> {
  const profile = await actor();
  const supabase = await createClient();
  const { error } = await supabase.from("task_comments").delete().eq("id", commentId).eq("author_id", profile.id);
  if (error) return { ok: false, message: "Comment could not be deleted." };
  return { ok: true, message: "Comment deleted." };
}

export async function toggleTaskCommentLikeAction(commentId: string): Promise<Result> {
  const profile = await actor();
  const supabase = await createClient();
  const { data: existing, error: readError } = await supabase
    .from("task_comment_likes")
    .select("comment_id")
    .eq("comment_id", commentId)
    .eq("user_id", profile.id)
    .maybeSingle();
  if (readError) return { ok: false, message: setupMessage() };
  if (existing) {
    const { error } = await supabase
      .from("task_comment_likes")
      .delete()
      .eq("comment_id", commentId)
      .eq("user_id", profile.id);
    if (error) return { ok: false, message: "Like could not be removed." };
    return { ok: true, message: "Like removed." };
  }
  const { error } = await supabase.from("task_comment_likes").insert({
    comment_id: commentId,
    user_id: profile.id,
  });
  if (error) return { ok: false, message: setupMessage() };
  return { ok: true, message: "Liked." };
}

export async function addChecklistItemAction(taskId: string, title: string): Promise<Result> {
  const profile = await actor();
  const supabase = await createClient();
  const clean = title.trim().slice(0, 240);
  if (!clean) return { ok: false, message: "Enter a checklist item." };
  const { error } = await supabase.from("task_checklist_items").insert({
    task_id: taskId,
    title: clean,
    created_by: profile.id,
  });
  if (error) {
    if (/task_checklist|schema cache/i.test(error.message)) return { ok: false, message: setupMessage() };
    return { ok: false, message: "Checklist item could not be added." };
  }
  return { ok: true, message: "Checklist item added." };
}

export async function toggleChecklistItemAction(itemId: string, done: boolean): Promise<Result> {
  await actor();
  const supabase = await createClient();
  const { error } = await supabase.from("task_checklist_items").update({ done }).eq("id", itemId);
  if (error) return { ok: false, message: "Checklist could not be updated." };
  return { ok: true, message: done ? "Item checked." : "Item unchecked." };
}

export async function deleteChecklistItemAction(itemId: string): Promise<Result> {
  await actor();
  const supabase = await createClient();
  const { error } = await supabase.from("task_checklist_items").delete().eq("id", itemId);
  if (error) return { ok: false, message: "Checklist item could not be removed." };
  return { ok: true, message: "Checklist item removed." };
}

export async function uploadTaskAttachmentAction(taskId: string, formData: FormData): Promise<Result> {
  const profile = await actor();
  const supabase = await createClient();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: "Choose a file to attach." };
  return saveUpload(supabase, taskId, profile.id, file);
}

export async function deleteTaskAttachmentAction(attachmentId: string): Promise<Result> {
  await actor();
  const supabase = await createClient();
  const { data } = await supabase
    .from("task_attachments")
    .select("id, file_path")
    .eq("id", attachmentId)
    .maybeSingle();
  if (!data) return { ok: false, message: "Attachment not found." };
  await supabase.storage.from(BUCKET).remove([String(data.file_path)]);
  const { error } = await supabase.from("task_attachments").delete().eq("id", attachmentId);
  if (error) return { ok: false, message: "Attachment could not be removed." };
  return { ok: true, message: "Attachment removed." };
}
