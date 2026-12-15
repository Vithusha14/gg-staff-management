"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { CheckCircle2, Download, Eye, Paperclip, Replace, Trash2, Upload } from "lucide-react";
import {
  deleteLeadAttachmentAction,
  listLeadAttachmentsAction,
  replaceLeadAttachmentAction,
  uploadLeadAttachmentAction,
  type LeadAttachment,
} from "@/app/lead-attachment-actions";

function fmt(iso: string) {
  try {
    return new Date(iso).toLocaleString("en-LK", {
      timeZone: "Asia/Colombo",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function bytes(n: number | null) {
  if (!n || n <= 0) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function LeadAttachmentPanel({
  leadId,
  category,
  title,
  description,
}: {
  leadId: string;
  category: "documents" | "payments";
  title: string;
  description?: string;
}) {
  const [pending, start] = useTransition();
  const [items, setItems] = useState<LeadAttachment[]>([]);
  const [label, setLabel] = useState("");
  const [fileName, setFileName] = useState("");
  const [outcome, setOutcome] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [loading, setLoading] = useState(true);
  const [replacingId, setReplacingId] = useState<string | null>(null);
  const [replaceName, setReplaceName] = useState("");
  const replaceInputRef = useRef<HTMLInputElement>(null);

  function reload() {
    setLoading(true);
    start(async () => {
      const res = await listLeadAttachmentsAction(leadId, category);
      if (res.ok) {
        setItems(res.items);
        setMsg(null);
      } else {
        setItems([]);
        setOk(false);
        setMsg(res.message);
      }
      setLoading(false);
    });
  }

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload when lead/category changes
  }, [leadId, category]);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setOk(false);
    if (!file) {
      setMsg("Choose a file to upload.");
      return;
    }
    const editedName = fileName.trim() || file.name;
    if (!editedName) {
      setMsg("Enter a file name.");
      return;
    }
    const fd = new FormData();
    fd.set("lead_id", leadId);
    fd.set("category", category);
    fd.set("title", label.trim() || editedName);
    fd.set("notes", label.trim());
    fd.set("outcome", outcome.trim());
    fd.set("file_name", editedName);
    fd.set("file", file);
    start(async () => {
      const res = await uploadLeadAttachmentAction(fd);
      if (res.ok) {
        setOk(true);
        setMsg(res.message);
        setLabel("");
        setFileName("");
        setOutcome("");
        setFile(null);
        if (res.attachment) setItems((prev) => [res.attachment!, ...prev]);
        else reload();
      } else {
        setOk(false);
        setMsg(res.message);
      }
    });
  }

  function onDelete(item: LeadAttachment) {
    if (!window.confirm(`Delete “${item.file_name}”? This cannot be undone.`)) return;
    setMsg(null);
    start(async () => {
      const res = await deleteLeadAttachmentAction(item.id);
      if (res.ok) {
        setOk(true);
        setMsg(res.message);
        setItems((prev) => prev.filter((row) => row.id !== item.id));
      } else {
        setOk(false);
        setMsg(res.message);
      }
    });
  }

  function startReplace(item: LeadAttachment) {
    setReplacingId(item.id);
    setReplaceName(item.file_name);
    setMsg(null);
    queueMicrotask(() => replaceInputRef.current?.click());
  }

  function onReplaceFilePicked(e: React.ChangeEvent<HTMLInputElement>) {
    const next = e.target.files?.[0] ?? null;
    e.target.value = "";
    if (!next || !replacingId) return;
    const name = replaceName.trim() || next.name;
    const fd = new FormData();
    fd.set("attachment_id", replacingId);
    fd.set("file_name", name);
    fd.set("file", next);
    start(async () => {
      const res = await replaceLeadAttachmentAction(fd);
      setReplacingId(null);
      if (res.ok && res.attachment) {
        setOk(true);
        setMsg(res.message);
        setItems((prev) =>
          prev.map((row) => (row.id === res.attachment!.id ? res.attachment! : row)),
        );
      } else {
        setOk(false);
        setMsg(res.ok ? "Replaced." : res.message);
      }
    });
  }

  return (
    <div className="space-y-5">
      {title ? <h3 className="text-sm font-bold text-[var(--text-primary)]">{title}</h3> : null}

      <input
        ref={replaceInputRef}
        type="file"
        className="hidden"
        accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp,application/pdf,image/*"
        onChange={onReplaceFilePicked}
      />

      <form
        className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)]/50 p-4"
        onSubmit={onSubmit}
      >
        <label className="block">
          <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]">
            Notes / label
          </span>
          <textarea
            className="min-h-[4.5rem] w-full rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-sky-500"
            placeholder={
              category === "payments"
                ? "Payment description / amount / currency…"
                : "Document name / status…"
            }
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]">
            Outcome (optional)
          </span>
          <input
            className="h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-3.5 text-sm text-[var(--text-primary)] outline-none focus:border-sky-500"
            value={outcome}
            onChange={(e) => setOutcome(e.target.value)}
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]">
            File upload
          </span>
          <input
            type="file"
            accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp,application/pdf,image/*"
            className="block w-full text-sm text-[var(--text-secondary)] file:mr-3 file:rounded-xl file:border-0 file:bg-sky-600 file:px-3.5 file:py-2.5 file:text-xs file:font-semibold file:text-white"
            onChange={(e) => {
              const next = e.target.files?.[0] ?? null;
              setFile(next);
              setFileName(next?.name ?? "");
            }}
          />
          <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
            {description || "PDF, Word, Excel, or image · max 15MB · saved to database"}
          </p>
        </label>
        {file ? (
          <label className="block">
            <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]">
              File name (edit before save)
            </span>
            <div className="flex items-center gap-2">
              <Paperclip className="size-4 shrink-0 text-[var(--text-muted)]" aria-hidden />
              <input
                className="h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-3.5 text-sm text-[var(--text-primary)] outline-none focus:border-sky-500"
                value={fileName}
                onChange={(e) => setFileName(e.target.value)}
                placeholder="e.g. Passport_John_Doe.pdf"
                maxLength={200}
                required
              />
            </div>
            <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
              Original size {bytes(file.size)} · change the name above if needed
            </p>
          </label>
        ) : null}
        <button
          type="submit"
          disabled={pending || !file}
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 text-sm font-bold text-white hover:bg-sky-500 disabled:opacity-60"
        >
          <Upload className="size-4" aria-hidden />
          {pending ? "Uploading…" : category === "payments" ? "Save payment file" : "Upload document"}
        </button>
        {msg ? (
          <p
            role={ok ? "status" : "alert"}
            className={`rounded-xl px-3 py-2 text-xs font-medium ${
              ok
                ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : "border border-rose-500/30 bg-rose-500/10 text-rose-600"
            }`}
          >
            {msg}
          </p>
        ) : null}
      </form>

      {loading ? (
        <p className="text-xs text-[var(--text-muted)]">Loading files…</p>
      ) : !items.length ? (
        <p className="rounded-2xl border border-dashed border-[var(--border)] px-4 py-8 text-center text-sm text-[var(--text-muted)]">
          No files saved yet.
        </p>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => (
            <li
              key={item.id}
              className="rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)]/40 px-4 py-3 text-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-[var(--text-primary)]">{item.title}</p>
                  {item.notes && item.notes !== item.title ? (
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{item.notes}</p>
                  ) : null}
                  {item.outcome ? (
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">Outcome: {item.outcome}</p>
                  ) : null}
                  <p className="mt-1 text-[10px] text-[var(--text-muted)]">
                    {item.file_name}
                    {item.file_size ? ` · ${bytes(item.file_size)}` : ""}
                    {` · ${fmt(item.created_at)}`}
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {item.staff_verified_at ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 className="size-3" aria-hidden />
                        Staff verified · {fmt(item.staff_verified_at)}
                      </span>
                    ) : item.staff_viewed_at ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold text-sky-700 dark:text-sky-300">
                        <Eye className="size-3" aria-hidden />
                        Staff viewed · {fmt(item.staff_viewed_at)}
                      </span>
                    ) : null}
                  </div>
                  {replacingId === item.id ? (
                    <label className="mt-2 block">
                      <span className="mb-1 block text-[10px] font-bold uppercase text-[var(--text-muted)]">
                        New file name
                      </span>
                      <input
                        className="h-9 w-full max-w-sm rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)]"
                        value={replaceName}
                        onChange={(e) => setReplaceName(e.target.value)}
                        placeholder="Replacement file name.pdf"
                      />
                      <p className="mt-1 text-[10px] text-[var(--text-muted)]">
                        Pick a file from the dialog that opened (or tap Replace again).
                      </p>
                    </label>
                  ) : null}
                </div>
                <div className="flex shrink-0 flex-wrap gap-1.5">
                  {item.download_url ? (
                    <a
                      href={item.download_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-xs font-semibold text-sky-600 hover:bg-[var(--bg-elevated)]"
                    >
                      <Download className="size-3.5" aria-hidden />
                      Open
                    </a>
                  ) : null}
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => startReplace(item)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] disabled:opacity-50"
                  >
                    <Replace className="size-3.5" aria-hidden />
                    Replace
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => onDelete(item)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-2.5 py-1.5 text-xs font-semibold text-rose-500 hover:bg-rose-500/10 disabled:opacity-50"
                  >
                    <Trash2 className="size-3.5" aria-hidden />
                    Delete
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
