"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  CheckSquare,
  Heart,
  ImagePlus,
  MessageSquare,
  Paperclip,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import {
  addChecklistItemAction,
  addTaskCommentAction,
  addTaskMemberAction,
  deleteChecklistItemAction,
  deleteTaskAttachmentAction,
  deleteTaskCommentAction,
  removeTaskMemberAction,
  toggleChecklistItemAction,
  toggleTaskCommentLikeAction,
  updateTaskCommentAction,
  uploadTaskAttachmentAction,
  type StaffDirectoryPerson,
  type TaskCardPayload,
} from "@/app/staff/task-board/card-actions";
import type { BoardStatus, BoardTask } from "@/app/staff/task-board/task-board";
import { enrichTaskCard } from "@/lib/tasks/enrich-card";
import { fetchTaskCard } from "@/lib/tasks/fetch-card";

const KANBAN: { id: BoardStatus; title: string }[] = [
  { id: "todo", title: "To Do" },
  { id: "in_progress", title: "In Progress" },
  { id: "blocked", title: "Review / Blocked" },
  { id: "completed", title: "Completed" },
];

function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "S"
  );
}

function when(iso: string) {
  return new Date(iso).toLocaleString("en-GB", {
    timeZone: "Asia/Colombo",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function mentionQuery(value: string, caret: number) {
  const before = value.slice(0, caret);
  const match = before.match(/(^|[\s\n])@([a-zA-Z0-9._-]*)$/);
  return match ? match[2] : null;
}

function renderBody(body: string) {
  const parts = body.split(/(@[a-zA-Z0-9._-]+)/g);
  return parts.map((part, index) =>
    part.startsWith("@") ? (
      <span key={`${part}-${index}`} className="font-semibold text-sky-400">
        {part}
      </span>
    ) : (
      <span key={`${part}-${index}`}>{part}</span>
    ),
  );
}

function isImage(mime: string | null, name: string) {
  return Boolean(mime?.startsWith("image/") || /\.(png|jpe?g|gif|webp)$/i.test(name));
}

function isVideo(mime: string | null, name: string) {
  return Boolean(mime?.startsWith("video/") || /\.(mp4|webm)$/i.test(name));
}

export function TaskCardDialog({
  task,
  initialCard,
  directory: initialDirectory,
  currentUserId,
  currentUserName,
  title,
  description,
  status,
  dueAt,
  pending,
  onTitle,
  onDescription,
  onStatus,
  onDueAt,
  onUseNow,
  onClose,
  onSave,
  onDelete,
  onCardSync,
}: {
  task: BoardTask;
  initialCard: TaskCardPayload | null;
  directory: StaffDirectoryPerson[];
  currentUserId: string;
  currentUserName: string;
  title: string;
  description: string;
  status: BoardStatus;
  dueAt: string;
  pending: boolean;
  onTitle: (value: string) => void;
  onDescription: (value: string) => void;
  onStatus: (value: BoardStatus) => void;
  onDueAt: (value: string) => void;
  onUseNow: () => void;
  onClose: () => void;
  onSave: () => void;
  onDelete: () => void;
  onCardSync?: (card: TaskCardPayload) => void;
}) {
  const [cardOverride, setCardOverride] = useState<TaskCardPayload | null>(null);
  const directory = initialDirectory;
  const card = useMemo(() => {
    const raw = cardOverride ?? initialCard;
    return raw ? enrichTaskCard(raw, directory) : null;
  }, [cardOverride, initialCard, directory]);
  const [comment, setComment] = useState("");
  const [commentFiles, setCommentFiles] = useState<File[]>([]);
  const [mentionOpen, setMentionOpen] = useState(false);
  const [mentionFilter, setMentionFilter] = useState("");
  const [mentionIndex, setMentionIndex] = useState(0);
  const [checkDraft, setCheckDraft] = useState("");
  const [memberQuery, setMemberQuery] = useState("");
  const [showMembers, setShowMembers] = useState(false);
  const [editingComment, setEditingComment] = useState<string | null>(null);
  const [editBody, setEditBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();
  const commentRef = useRef<HTMLTextAreaElement>(null);

  const previews = useMemo(
    () =>
      commentFiles.map((file) => ({
        name: file.name,
        url: file.type.startsWith("image/") || file.type.startsWith("video/") ? URL.createObjectURL(file) : null,
        image: file.type.startsWith("image/"),
        video: file.type.startsWith("video/"),
      })),
    [commentFiles],
  );

  useEffect(() => {
    return () => {
      for (const preview of previews) {
        if (preview.url) URL.revokeObjectURL(preview.url);
      }
    };
  }, [previews]);

  async function reload() {
    const next = await fetchTaskCard(task.id);
    setCardOverride(next);
    onCardSync?.(next);
  }

  useEffect(() => {
    if (cardOverride) onCardSync?.(cardOverride);
  }, [cardOverride, onCardSync]);

  const checklist = card?.checklist ?? [];
  const doneCount = checklist.filter((item) => item.done).length;
  const progress = checklist.length ? Math.round((doneCount / checklist.length) * 100) : 0;
  const memberIds = new Set((card?.members ?? []).map((member) => member.id));
  const visibleMembers = (card?.members ?? []).filter((member) => member.id !== task.assigneeId);
  const people = useMemo(() => {
    const query = memberQuery.trim().toLowerCase();
    return directory.filter((person) => {
      if (person.id === task.assigneeId || person.id === currentUserId) return false;
      if (!query) return true;
      return `${person.fullName} ${person.username} ${person.jobTitle ?? ""}`.toLowerCase().includes(query);
    });
  }, [directory, currentUserId, memberQuery, task.assigneeId]);
  const mentionMatches = useMemo(() => {
    const query = mentionFilter.toLowerCase();
    return directory
      .filter((person) => person.id !== currentUserId)
      .filter((person) => !query || `${person.username} ${person.fullName}`.toLowerCase().includes(query))
      .slice(0, 8);
  }, [directory, currentUserId, mentionFilter]);

  function patchCard(update: (current: TaskCardPayload) => TaskCardPayload) {
    setCardOverride((current) => {
      const base = current ?? initialCard;
      if (!base) return current;
      return update(enrichTaskCard(base, directory));
    });
  }

  function run(
    action: () => Promise<{ ok: boolean; message: string }>,
    optimistic?: () => void,
    reloadAfter = false,
  ) {
    setError(null);
    optimistic?.();
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        setError(result.message);
        try {
          await reload();
        } catch {
          /* keep the error already shown */
        }
        return;
      }
      if (reloadAfter) {
        try {
          await reload();
        } catch {
          setError("Saved, but the card could not refresh.");
        }
      }
    });
  }

  function insertMention(person: StaffDirectoryPerson) {
    const el = commentRef.current;
    const caret = el?.selectionStart ?? comment.length;
    const before = comment.slice(0, caret).replace(/@([a-zA-Z0-9._-]*)$/, `@${person.username} `);
    const next = `${before}${comment.slice(caret)}`;
    setComment(next);
    setMentionOpen(false);
    requestAnimationFrame(() => {
      el?.focus();
      const pos = before.length;
      el?.setSelectionRange(pos, pos);
    });
  }

  function addMember(person: StaffDirectoryPerson) {
    run(
      () => addTaskMemberAction(task.id, person.id),
      () =>
        patchCard((current) => ({
          ...current,
          members: current.members.some((item) => item.id === person.id)
            ? current.members
            : [...current.members, { id: person.id, fullName: person.fullName, username: person.username }],
        })),
      true,
    );
  }

  function removeMember(personId: string) {
    run(
      () => removeTaskMemberAction(task.id, personId),
      () =>
        patchCard((current) => ({
          ...current,
          members: current.members.filter((item) => item.id !== personId),
        })),
      true,
    );
  }

  const input =
    "rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-sky-500";

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-3 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-task-title"
      onClick={onClose}
    >
      <div
        className="my-3 grid w-full max-w-6xl overflow-hidden rounded-3xl border border-white/10 bg-[var(--bg-surface)] shadow-2xl lg:grid-cols-[minmax(0,1.35fr)_minmax(20rem,0.9fr)]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="space-y-5 p-4 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <input
                id="edit-task-title"
                className="w-full bg-transparent text-2xl font-bold tracking-tight text-[var(--text-primary)] outline-none"
                value={title}
                maxLength={160}
                onChange={(event) => onTitle(event.target.value)}
              />
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Shared card. Members, comments, likes and files stay visible to everyone on this task.
              </p>
            </div>
            <button type="button" className="rounded-full p-2 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]" onClick={onClose}>
              <X className="size-4" />
            </button>
          </div>

          <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-3">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Members</p>
                <p className="text-[11px] text-[var(--text-muted)]">Add people, or remove anyone except the owner.</p>
              </div>
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-full bg-sky-600 px-3 py-1.5 text-[11px] font-semibold text-white"
                onClick={() => setShowMembers((value) => !value)}
              >
                <UserPlus className="size-3.5" />
                {showMembers ? "Done" : "Add or remove"}
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <span className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] px-2 py-1 text-xs">
                <span className="flex size-7 items-center justify-center rounded-full bg-sky-600 text-[10px] font-bold text-white">
                  {initials(task.assigneeName || currentUserName)}
                </span>
                <span>
                  <span className="block font-semibold">{task.assigneeName || currentUserName}</span>
                  <span className="block text-[10px] text-[var(--text-muted)]">Owner</span>
                </span>
              </span>
              {visibleMembers.map((member) => (
                <span key={member.id} className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] px-2 py-1 text-xs">
                  <span className="flex size-7 items-center justify-center rounded-full bg-slate-600 text-[10px] font-bold text-white">
                    {initials(member.fullName)}
                  </span>
                  <span>
                    <span className="block font-semibold">{member.fullName}</span>
                    <span className="block text-[10px] text-[var(--text-muted)]">@{member.username}</span>
                  </span>
                  <button
                    type="button"
                    className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold text-rose-400 hover:bg-rose-500/15"
                    aria-label={`Remove ${member.fullName}`}
                    onClick={() => removeMember(member.id)}
                  >
                    Remove
                  </button>
                </span>
              ))}
              {!card ? <span className="h-8 w-28 animate-pulse rounded-full bg-[var(--bg-elevated)]" /> : null}
            </div>
            {showMembers ? (
              <div className="mt-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-3">
                <input
                  className={`${input} mb-2 w-full`}
                  placeholder="Search name or @username"
                  value={memberQuery}
                  onChange={(event) => setMemberQuery(event.target.value)}
                  autoFocus
                />
                <ul className="max-h-64 space-y-1 overflow-y-auto">
                  {people.map((person) => {
                    const added = memberIds.has(person.id);
                    return (
                      <li key={person.id} className="flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 hover:bg-[var(--bg-elevated)]">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="flex size-8 items-center justify-center rounded-full bg-slate-600 text-[10px] font-bold text-white">
                            {initials(person.fullName)}
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium">{person.fullName}</span>
                            <span className="block truncate text-[11px] text-[var(--text-muted)]">
                              @{person.username}
                              {person.jobTitle ? ` · ${person.jobTitle}` : ""}
                            </span>
                          </span>
                        </span>
                        {added ? (
                          <button
                            type="button"
                            className="rounded-lg border border-rose-400/40 px-2.5 py-1 text-[11px] font-semibold text-rose-400"
                            onClick={() => removeMember(person.id)}
                          >
                            Remove
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="rounded-lg bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                            onClick={() => addMember(person)}
                          >
                            Add
                          </button>
                        )}
                      </li>
                    );
                  })}
                  {!people.length ? <li className="px-2 py-3 text-xs text-[var(--text-muted)]">No staff match that search.</li> : null}
                </ul>
              </div>
            ) : null}
          </section>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Status</span>
              <select className={`${input} w-full`} value={status} onChange={(event) => onStatus(event.target.value as BoardStatus)}>
                {KANBAN.map((col) => (
                  <option key={col.id} value={col.id}>
                    {col.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Due date
                <button type="button" className="normal-case tracking-normal text-sky-400 hover:underline" onClick={onUseNow}>
                  Use now
                </button>
              </span>
              <input type="datetime-local" className={`${input} w-full`} value={dueAt} onChange={(event) => onDueAt(event.target.value)} />
            </label>
          </div>

          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold">Description</span>
            <textarea
              className={`${input} min-h-28 w-full`}
              value={description}
              onChange={(event) => onDescription(event.target.value)}
              placeholder="Add a more detailed description…"
            />
          </label>

          <section>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                <CheckSquare className="size-4" /> Checklist
              </h3>
              <span className="text-xs tabular-nums text-[var(--text-muted)]">{progress}%</span>
            </div>
            <div className="mb-2 h-2 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
              <div className="h-full rounded-full bg-sky-500 transition-[width]" style={{ width: `${progress}%` }} />
            </div>
            <ul className="space-y-1.5">
              {checklist.map((item) => (
                <li key={item.id} className="flex items-center gap-2 rounded-xl px-1 py-1 text-sm">
                  <input
                    type="checkbox"
                    checked={item.done}
                    onChange={(event) =>
                      run(
                        () => toggleChecklistItemAction(item.id, event.target.checked),
                        () =>
                          patchCard((current) => ({
                            ...current,
                            checklist: current.checklist.map((row) =>
                              row.id === item.id ? { ...row, done: event.target.checked } : row,
                            ),
                          })),
                      )
                    }
                  />
                  <span className={item.done ? "text-[var(--text-muted)] line-through" : ""}>{item.title}</span>
                  <button
                    type="button"
                    className="ml-auto text-[var(--text-muted)] hover:text-rose-400"
                    onClick={() =>
                      run(
                        () => deleteChecklistItemAction(item.id),
                        () =>
                          patchCard((current) => ({
                            ...current,
                            checklist: current.checklist.filter((row) => row.id !== item.id),
                          })),
                      )
                    }
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
            <div className="mt-2 flex gap-2">
              <input className={`${input} min-w-0 flex-1`} placeholder="Add an item" value={checkDraft} onChange={(event) => setCheckDraft(event.target.value)} />
              <button
                type="button"
                className="rounded-xl bg-sky-600 px-3 py-2 text-xs font-semibold text-white"
                disabled={busy || !checkDraft.trim()}
                onClick={() => {
                  const value = checkDraft;
                  setCheckDraft("");
                  run(() => addChecklistItemAction(task.id, value), undefined, true);
                }}
              >
                Add
              </button>
            </div>
          </section>

          <section>
            <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
              <Paperclip className="size-4" /> Attachments
            </h3>
            <ul className="space-y-2">
              {(card?.attachments ?? []).map((file) => (
                <li key={file.id} className="rounded-xl border border-[var(--border)] p-2 text-sm">
                  {file.downloadUrl && isImage(file.mime, file.fileName) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={file.downloadUrl} alt={file.fileName} className="mb-2 max-h-40 rounded-lg object-cover" />
                  ) : null}
                  {file.downloadUrl && isVideo(file.mime, file.fileName) ? (
                    <video src={file.downloadUrl} controls className="mb-2 max-h-40 rounded-lg" />
                  ) : null}
                  <div className="flex items-center gap-2">
                    {file.downloadUrl ? (
                      <a href={file.downloadUrl} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-sky-400 hover:underline">
                        {file.fileName}
                      </a>
                    ) : (
                      <span className="min-w-0 flex-1 truncate">{file.fileName}</span>
                    )}
                    <button
                      type="button"
                      className="text-[var(--text-muted)] hover:text-rose-400"
                      onClick={() =>
                        run(
                          () => deleteTaskAttachmentAction(file.id),
                          () =>
                            patchCard((current) => ({
                              ...current,
                              attachments: current.attachments.filter((row) => row.id !== file.id),
                            })),
                        )
                      }
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            <label className="mt-2 inline-flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-[var(--border)] px-3 py-2 text-xs font-semibold">
              <ImagePlus className="size-3.5" />
              Add file or image
              <input
                type="file"
                accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,video/mp4,video/webm"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (!file) return;
                  const form = new FormData();
                  form.set("file", file);
                  run(() => uploadTaskAttachmentAction(task.id, form), undefined, true);
                }}
              />
            </label>
          </section>

          {error ? <p className="text-sm text-rose-400">{error}</p> : null}

          <div className="flex flex-wrap justify-between gap-2 border-t border-[var(--border)] pt-4">
            <button type="button" className="inline-flex items-center gap-1 rounded-xl border border-rose-300/50 px-3 py-1.5 text-xs font-semibold text-rose-400" onClick={onDelete}>
              <Trash2 className="size-3.5" />
              Delete
            </button>
            <div className="flex gap-2">
              <button type="button" className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-semibold" onClick={onClose}>
                Cancel
              </button>
              <button type="button" className="rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60" disabled={pending} onClick={onSave}>
                Save changes
              </button>
            </div>
          </div>
        </div>

        <aside className="flex max-h-[90vh] flex-col border-t border-[var(--border)] bg-[var(--bg-card)] lg:border-l lg:border-t-0">
          <div className="border-b border-[var(--border)] px-4 py-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <MessageSquare className="size-4" /> Comments
            </h3>
            <p className="mt-1 text-[11px] text-[var(--text-muted)]">Type @ to mention a username, like Instagram.</p>
          </div>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3">
            {!card ? (
              <div className="space-y-3">
                <div className="h-12 animate-pulse rounded-2xl bg-[var(--bg-elevated)]" />
                <div className="h-12 animate-pulse rounded-2xl bg-[var(--bg-elevated)]" />
              </div>
            ) : null}
            {(card?.comments ?? []).map((item) => (
              <article key={item.id} className="flex items-start gap-2">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-slate-600 text-[10px] font-bold text-white">
                  {initials(item.authorName)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs">
                    <span className="font-semibold">{item.authorName}</span>{" "}
                    <span className="text-[var(--text-muted)]">@{item.authorUsername}</span>{" "}
                    <span className="text-[var(--text-muted)]">
                      {when(item.createdAt)}
                      {item.editedAt ? " · edited" : ""}
                    </span>
                  </p>
                  {editingComment === item.id ? (
                    <div className="mt-1 space-y-1">
                      <textarea className={`${input} w-full`} value={editBody} onChange={(event) => setEditBody(event.target.value)} />
                      <div className="flex gap-2 text-xs">
                        <button
                          type="button"
                          className="font-semibold text-sky-400"
                          onClick={() => {
                            const id = item.id;
                            const body = editBody;
                            setEditingComment(null);
                            run(
                              () => updateTaskCommentAction(id, body),
                              () =>
                                patchCard((current) => ({
                                  ...current,
                                  comments: current.comments.map((commentItem) =>
                                    commentItem.id === id ? { ...commentItem, body, editedAt: new Date().toISOString() } : commentItem,
                                  ),
                                })),
                            );
                          }}
                        >
                          Save
                        </button>
                        <button type="button" onClick={() => setEditingComment(null)}>
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : item.body ? (
                    <p className="mt-1 text-sm leading-6">{renderBody(item.body)}</p>
                  ) : null}
                  {item.files.length ? (
                    <div className="mt-2 grid gap-2">
                      {item.files.map((file) =>
                        file.downloadUrl && isImage(file.mime, file.fileName) ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img key={file.id} src={file.downloadUrl} alt={file.fileName} className="max-h-48 rounded-xl object-cover" />
                        ) : file.downloadUrl && isVideo(file.mime, file.fileName) ? (
                          <video key={file.id} src={file.downloadUrl} controls className="max-h-48 rounded-xl" />
                        ) : (
                          <a key={file.id} href={file.downloadUrl ?? "#"} target="_blank" rel="noreferrer" className="text-xs text-sky-400 hover:underline">
                            {file.fileName}
                          </a>
                        ),
                      )}
                    </div>
                  ) : null}
                  <div className="mt-1 flex items-center gap-3 text-[11px] text-[var(--text-muted)]">
                    <button
                      type="button"
                      className={`inline-flex items-center gap-1 ${item.likedByMe ? "text-rose-400" : "hover:text-rose-400"}`}
                      onClick={() =>
                        run(
                          () => toggleTaskCommentLikeAction(item.id),
                          () =>
                            patchCard((current) => ({
                              ...current,
                              comments: current.comments.map((commentItem) =>
                                commentItem.id === item.id
                                  ? {
                                      ...commentItem,
                                      likedByMe: !commentItem.likedByMe,
                                      likeCount: Math.max(0, commentItem.likeCount + (commentItem.likedByMe ? -1 : 1)),
                                    }
                                  : commentItem,
                              ),
                            })),
                        )
                      }
                    >
                      <Heart className={`size-3.5 ${item.likedByMe ? "fill-current" : ""}`} />
                      {item.likeCount ? `${item.likeCount} ${item.likeCount === 1 ? "like" : "likes"}` : "Like"}
                    </button>
                    {item.authorId === currentUserId ? (
                      <>
                        <button
                          type="button"
                          className="hover:underline"
                          onClick={() => {
                            setEditingComment(item.id);
                            setEditBody(item.body);
                          }}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="hover:underline"
                          onClick={() =>
                            run(
                              () => deleteTaskCommentAction(item.id),
                              () =>
                                patchCard((current) => ({
                                  ...current,
                                  comments: current.comments.filter((commentItem) => commentItem.id !== item.id),
                                })),
                            )
                          }
                        >
                          Delete
                        </button>
                      </>
                    ) : null}
                  </div>
                </div>
              </article>
            ))}
          </div>
          <div className="relative border-t border-[var(--border)] p-3">
            {mentionOpen && mentionMatches.length ? (
              <ul className="absolute bottom-full left-3 right-3 z-10 mb-2 max-h-56 overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-1 shadow-2xl">
                <li className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Mention</li>
                {mentionMatches.map((person, index) => (
                  <li key={person.id}>
                    <button
                      type="button"
                      className={`flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-sm ${index === mentionIndex ? "bg-sky-600 text-white" : "hover:bg-[var(--bg-elevated)]"}`}
                      onMouseDown={(event) => {
                        event.preventDefault();
                        insertMention(person);
                      }}
                    >
                      <span className="flex size-8 items-center justify-center rounded-full bg-slate-600 text-[10px] font-bold text-white">
                        {initials(person.fullName)}
                      </span>
                      <span>
                        <span className="block font-semibold">@{person.username}</span>
                        <span className={`block text-[11px] ${index === mentionIndex ? "text-white/80" : "text-[var(--text-muted)]"}`}>{person.fullName}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="flex items-start gap-2">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sky-600 text-[10px] font-bold text-white">
                {initials(currentUserName)}
              </span>
              <div className="min-w-0 flex-1">
                <textarea
                  ref={commentRef}
                  className={`${input} min-h-16 w-full`}
                  placeholder="Write a comment… type @ to mention someone"
                  value={comment}
                  onChange={(event) => {
                    const value = event.target.value;
                    setComment(value);
                    const query = mentionQuery(value, event.target.selectionStart ?? value.length);
                    setMentionOpen(query !== null);
                    setMentionFilter(query ?? "");
                    setMentionIndex(0);
                  }}
                  onKeyDown={(event) => {
                    if (!mentionOpen || mentionMatches.length === 0) return;
                    if (event.key === "ArrowDown") {
                      event.preventDefault();
                      setMentionIndex((value) => (value + 1) % mentionMatches.length);
                    } else if (event.key === "ArrowUp") {
                      event.preventDefault();
                      setMentionIndex((value) => (value - 1 + mentionMatches.length) % mentionMatches.length);
                    } else if (event.key === "Enter" || event.key === "Tab") {
                      event.preventDefault();
                      insertMention(mentionMatches[mentionIndex] ?? mentionMatches[0]);
                    } else if (event.key === "Escape") {
                      setMentionOpen(false);
                    }
                  }}
                />
                {previews.length ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {previews.map((preview) => (
                      <span key={preview.name} className="relative overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)]">
                        {preview.url && preview.image ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={preview.url} alt={preview.name} className="h-16 w-16 object-cover" />
                        ) : preview.url && preview.video ? (
                          <video src={preview.url} className="h-16 w-24 object-cover" />
                        ) : (
                          <span className="block max-w-36 truncate px-2 py-2 text-[11px]">{preview.name}</span>
                        )}
                      </span>
                    ))}
                    <button type="button" className="text-[11px] text-[var(--text-muted)] hover:underline" onClick={() => setCommentFiles([])}>
                      Clear files
                    </button>
                  </div>
                ) : null}
                <div className="mt-2 flex items-center justify-between gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]">
                    <Paperclip className="size-3.5" />
                    Photo / file
                    <input
                      type="file"
                      multiple
                      accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,video/mp4,video/webm"
                      className="hidden"
                      onChange={(event) => {
                        setCommentFiles(Array.from(event.target.files ?? []).slice(0, 6));
                        event.target.value = "";
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    className="rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
                    disabled={busy || (!comment.trim() && commentFiles.length === 0)}
                    onClick={() => {
                      const form = new FormData();
                      form.set("taskId", task.id);
                      form.set("body", comment);
                      for (const file of commentFiles) form.append("files", file);
                      const body = comment;
                      const files = commentFiles;
                      setComment("");
                      setCommentFiles([]);
                      setMentionOpen(false);
                      run(
                        () => addTaskCommentAction(form),
                        () =>
                          patchCard((current) => ({
                            ...current,
                            comments: [
                              {
                                id: `pending-${Date.now()}`,
                                authorId: currentUserId,
                                authorName: currentUserName,
                                authorUsername: directory.find((person) => person.id === currentUserId)?.username || "you",
                                body,
                                createdAt: new Date().toISOString(),
                                editedAt: null,
                                likeCount: 0,
                                likedByMe: false,
                                files: files.map((file, index) => ({
                                  id: `pending-file-${index}`,
                                  fileName: file.name,
                                  mime: file.type || null,
                                  downloadUrl: null,
                                })),
                              },
                              ...current.comments,
                            ],
                          })),
                        true,
                      );
                    }}
                  >
                    Post
                  </button>
                </div>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
