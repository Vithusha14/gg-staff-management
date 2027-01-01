import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

export type StaffDirectoryPerson = {
  id: string;
  fullName: string;
  username: string;
  jobTitle: string | null;
  department: string | null;
};

export type TaskMember = { id: string; fullName: string; username: string };
export type TaskCommentFile = {
  id: string;
  fileName: string;
  mime: string | null;
  downloadUrl: string | null;
};
export type TaskComment = {
  id: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
  body: string;
  createdAt: string;
  editedAt: string | null;
  likeCount: number;
  likedByMe: boolean;
  files: TaskCommentFile[];
};
export type TaskChecklistItem = { id: string; title: string; done: boolean };
export type TaskAttachment = {
  id: string;
  fileName: string;
  mime: string | null;
  createdAt: string;
  downloadUrl: string | null;
};

export type TaskCardPayload = {
  members: TaskMember[];
  comments: TaskComment[];
  checklist: TaskChecklistItem[];
  attachments: TaskAttachment[];
  directory: StaffDirectoryPerson[];
  collabReady: boolean;
};

const BUCKET = "task-attachments";

type AttachmentRow = {
  id: string;
  file_name: string;
  file_path: string;
  file_mime: string | null;
  created_at: string;
  comment_id?: string | null;
};

async function signedUrls(supabase: SupabaseClient, paths: string[]) {
  const urls = new Map<string, string>();
  if (!paths.length) return urls;
  const signed = await supabase.storage.from(BUCKET).createSignedUrls(paths, 3600);
  for (const item of signed.data ?? []) {
    if (item.path && item.signedUrl) urls.set(item.path, item.signedUrl);
  }
  return urls;
}

export async function loadTaskCard(
  supabase: SupabaseClient,
  taskId: string,
  userId: string,
): Promise<TaskCardPayload> {
  const [membersRes, commentsRes, checklistRes, attachmentsRes] = await Promise.all([
    supabase.from("task_members").select("user_id").eq("task_id", taskId),
    supabase
      .from("task_comments")
      .select("id, author_id, body, created_at, edited_at")
      .eq("task_id", taskId)
      .order("created_at", { ascending: false }),
    supabase
      .from("task_checklist_items")
      .select("id, title, done")
      .eq("task_id", taskId)
      .order("sort_order", { ascending: true }),
    supabase
      .from("task_attachments")
      .select("id, file_name, file_path, file_mime, created_at, comment_id")
      .eq("task_id", taskId)
      .order("created_at", { ascending: false }),
  ]);

  const collabReady = !membersRes.error && !commentsRes.error;
  let attachmentRows: AttachmentRow[] = (attachmentsRes.data ?? []) as AttachmentRow[];
  if (attachmentsRes.error) {
    const fallback = await supabase
      .from("task_attachments")
      .select("id, file_name, file_path, file_mime, created_at")
      .eq("task_id", taskId)
      .order("created_at", { ascending: false });
    attachmentRows = (fallback.data ?? []) as AttachmentRow[];
  }

  const commentIds = (commentsRes.data ?? []).map((row) => String(row.id));
  const [likesRes, urlByPath] = await Promise.all([
    commentIds.length
      ? supabase.from("task_comment_likes").select("comment_id, user_id").in("comment_id", commentIds)
      : Promise.resolve({ data: [] as { comment_id: string; user_id: string }[], error: null }),
    signedUrls(
      supabase,
      attachmentRows.map((row) => String(row.file_path)),
    ),
  ]);

  const likes = likesRes.error ? [] : (likesRes.data ?? []);
  const signed = attachmentRows.map((row) => ({
    id: String(row.id),
    fileName: String(row.file_name),
    mime: row.file_mime ?? null,
    createdAt: String(row.created_at),
    commentId: row.comment_id ? String(row.comment_id) : null,
    downloadUrl: urlByPath.get(String(row.file_path)) ?? null,
  }));

  return {
    collabReady,
    directory: [],
    members: (membersRes.data ?? []).map((row) => ({
      id: String(row.user_id),
      fullName: "Staff",
      username: "staff",
    })),
    comments: (commentsRes.data ?? []).map((row) => {
      const commentLikes = likes.filter((like) => String(like.comment_id) === String(row.id));
      return {
        id: String(row.id),
        authorId: String(row.author_id),
        authorName: "Staff",
        authorUsername: "staff",
        body: String(row.body ?? ""),
        createdAt: String(row.created_at),
        editedAt: row.edited_at ? String(row.edited_at) : null,
        likeCount: commentLikes.length,
        likedByMe: commentLikes.some((like) => String(like.user_id) === userId),
        files: signed
          .filter((file) => file.commentId === String(row.id))
          .map((file) => ({
            id: file.id,
            fileName: file.fileName,
            mime: file.mime,
            downloadUrl: file.downloadUrl,
          })),
      };
    }),
    checklist: (checklistRes.data ?? []).map((row) => ({
      id: String(row.id),
      title: String(row.title),
      done: Boolean(row.done),
    })),
    attachments: signed
      .filter((file) => !file.commentId)
      .map((file) => ({
        id: file.id,
        fileName: file.fileName,
        mime: file.mime,
        createdAt: file.createdAt,
        downloadUrl: file.downloadUrl,
      })),
  };
}
