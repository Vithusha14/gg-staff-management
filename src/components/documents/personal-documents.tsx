"use client";

import { useState, useTransition, type ReactNode } from "react";
import {
  Download,
  FileText,
  Pencil,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  deletePersonalDocumentAction,
  openPersonalDocumentAction,
  replacePersonalDocumentAction,
  updatePersonalDocumentAction,
  uploadPersonalDocumentAction,
  type PersonalDocument,
} from "@/app/staff/personal-documents/actions";

const CATEGORIES = [
  { id: "nic", label: "NIC", hint: "National identity card" },
  { id: "offer_letter", label: "Offer letter", hint: "Signed offer" },
  { id: "passport", label: "Passport", hint: "Photo page" },
  { id: "contract", label: "Contract", hint: "Employment contract" },
  { id: "certificate", label: "Certificate", hint: "Qualification" },
  { id: "bank", label: "Bank details", hint: "Account proof" },
  { id: "other", label: "Other", hint: "Any other paper" },
] as const;

type CategoryId = (typeof CATEGORIES)[number]["id"];

function categoryLabel(id: string) {
  return CATEGORIES.find((item) => item.id === id)?.label ?? "Document";
}

function formatSize(bytes: number) {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function PersonalDocuments({
  documents,
  setupNeeded,
}: {
  documents: PersonalDocument[];
  setupNeeded: boolean;
}) {
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [editing, setEditing] = useState<PersonalDocument | null>(null);
  const [replacing, setReplacing] = useState<PersonalDocument | null>(null);
  const [preset, setPreset] = useState<CategoryId>("nic");

  function run(action: () => Promise<{ ok: boolean; message: string; url?: string }>, close?: () => void) {
    setNotice("");
    setError("");
    start(async () => {
      const result = await action();
      if (result.ok) {
        setNotice(result.message);
        close?.();
        if (result.url) window.open(result.url, "_blank", "noopener,noreferrer");
      } else {
        setError(result.message);
      }
    });
  }

  const present = new Set(documents.map((doc) => doc.category));

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--accent)]">Employee Services</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text-primary)]">Documents</h1>
          <p className="mt-1 max-w-xl text-sm text-[var(--text-muted)]">
            Keep your NIC, offer letter, and other personal papers here. Only you can open or change them.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setPreset("other");
            setUploadOpen(true);
          }}
          className="inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white shadow-sm hover:opacity-90"
        >
          <Upload className="size-4" />
          Upload document
        </button>
      </div>

      {setupNeeded ? (
        <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-200">
          Run migration 20261218100000_staff_personal_documents.sql in the Supabase SQL editor, then reload this page.
        </p>
      ) : null}
      {notice ? (
        <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-200">
          {error}
        </p>
      ) : null}

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {CATEGORIES.filter((item) => item.id !== "other").map((item) => {
          const saved = documents.find((doc) => doc.category === item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (saved) setEditing(saved);
                else {
                  setPreset(item.id);
                  setUploadOpen(true);
                }
              }}
              className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 text-left shadow-sm transition hover:border-[var(--accent)]"
            >
              <p className="text-sm font-semibold text-[var(--text-primary)]">{item.label}</p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                {saved ? saved.title : present.has(item.id) ? "On file" : item.hint}
              </p>
              <p className={`mt-3 text-xs font-semibold ${saved ? "text-emerald-600" : "text-[var(--accent)]"}`}>
                {saved ? "Edit" : "Upload"}
              </p>
            </button>
          );
        })}
      </section>

      <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] shadow-sm">
        <div className="border-b border-[var(--border)] px-5 py-4">
          <h2 className="text-sm font-bold text-[var(--text-primary)]">Your files</h2>
          <p className="text-xs text-[var(--text-muted)]">{documents.length} document{documents.length === 1 ? "" : "s"}</p>
        </div>
        {documents.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <FileText className="mx-auto size-8 text-[var(--text-muted)]" />
            <p className="mt-3 text-sm font-semibold text-[var(--text-primary)]">No documents yet</p>
            <p className="mt-1 text-sm text-[var(--text-muted)]">Upload your NIC or offer letter to start the file.</p>
          </div>
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {documents.map((doc) => (
              <li key={doc.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)]/10 text-[var(--accent)]">
                  <FileText className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-[var(--text-primary)]">{doc.title}</p>
                  <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
                    {categoryLabel(doc.category)}
                    {doc.fileName ? ` · ${doc.fileName}` : ""}
                    {formatSize(doc.sizeBytes) ? ` · ${formatSize(doc.sizeBytes)}` : ""}
                    {formatDate(doc.updatedAt) ? ` · ${formatDate(doc.updatedAt)}` : ""}
                  </p>
                  {doc.notes ? <p className="mt-1 line-clamp-1 text-xs text-[var(--text-secondary)]">{doc.notes}</p> : null}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <IconButton label="Open" disabled={pending} onClick={() => run(() => openPersonalDocumentAction(doc.id))}>
                    <Download className="size-4" />
                  </IconButton>
                  <IconButton label="Rename and edit" disabled={pending} onClick={() => setEditing(doc)}>
                    <Pencil className="size-4" />
                  </IconButton>
                  <IconButton label="Replace file" disabled={pending} onClick={() => setReplacing(doc)}>
                    <RefreshCw className="size-4" />
                  </IconButton>
                  <IconButton
                    label="Remove"
                    disabled={pending}
                    onClick={() => {
                      if (window.confirm(`Remove “${doc.title}”? This cannot be undone.`)) {
                        run(() => deletePersonalDocumentAction(doc.id));
                      }
                    }}
                  >
                    <Trash2 className="size-4" />
                  </IconButton>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {uploadOpen ? (
        <Dialog title="Upload document" onClose={() => setUploadOpen(false)}>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              run(() => uploadPersonalDocumentAction(data), () => setUploadOpen(false));
            }}
          >
            <DetailsFields category={preset} />
            <FileField />
            <DialogActions pending={pending} label="Upload" onCancel={() => setUploadOpen(false)} />
          </form>
        </Dialog>
      ) : null}

      {editing ? (
        <Dialog title="Edit document" onClose={() => setEditing(null)}>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              data.set("id", editing.id);
              run(() => updatePersonalDocumentAction(data), () => setEditing(null));
            }}
          >
            <DetailsFields
              category={editing.category}
              title={editing.title}
              notes={editing.notes}
            />
            <p className="text-xs text-[var(--text-muted)]">Current file: {editing.fileName}</p>
            <DialogActions pending={pending} label="Save changes" onCancel={() => setEditing(null)} />
          </form>
        </Dialog>
      ) : null}

      {replacing ? (
        <Dialog title={`Replace ${replacing.title}`} onClose={() => setReplacing(null)}>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              data.set("id", replacing.id);
              run(() => replacePersonalDocumentAction(data), () => setReplacing(null));
            }}
          >
            <p className="text-sm text-[var(--text-muted)]">
              The new file replaces {replacing.fileName}. The name and category stay the same.
            </p>
            <FileField />
            <DialogActions pending={pending} label="Replace file" onCancel={() => setReplacing(null)} />
          </form>
        </Dialog>
      ) : null}
    </div>
  );
}

function DetailsFields({
  category,
  title = "",
  notes = "",
}: {
  category: CategoryId;
  title?: string;
  notes?: string;
}) {
  return (
    <>
      <label className="block text-sm font-medium text-[var(--text-primary)]">
        Document name
        <input
          name="title"
          required
          minLength={2}
          maxLength={120}
          defaultValue={title}
          placeholder="NIC — front and back"
          className="mt-1 h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 text-sm outline-none focus:border-[var(--accent)]"
        />
      </label>
      <label className="block text-sm font-medium text-[var(--text-primary)]">
        Type
        <select
          name="category"
          defaultValue={category}
          className="mt-1 h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 text-sm outline-none focus:border-[var(--accent)]"
        >
          {CATEGORIES.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm font-medium text-[var(--text-primary)]">
        Note
        <textarea
          name="notes"
          maxLength={500}
          defaultValue={notes}
          rows={3}
          placeholder="Optional, for example expiry or issue date"
          className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
        />
      </label>
    </>
  );
}

function FileField() {
  return (
    <label className="block text-sm font-medium text-[var(--text-primary)]">
      File
      <input
        name="file"
        type="file"
        required
        accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,application/pdf,image/png,image/jpeg,image/webp"
        className="mt-1 block w-full text-sm text-[var(--text-secondary)] file:mr-3 file:rounded-lg file:border-0 file:bg-[var(--accent)] file:px-3 file:py-2 file:text-sm file:font-semibold file:text-white"
      />
      <span className="mt-1 block text-xs font-normal text-[var(--text-muted)]">PDF, Word, or image. 10 MB maximum.</span>
    </label>
  );
}

function DialogActions({
  pending,
  label,
  onCancel,
}: {
  pending: boolean;
  label: string;
  onCancel: () => void;
}) {
  return (
    <div className="flex justify-end gap-2 pt-1">
      <button
        type="button"
        onClick={onCancel}
        className="h-10 rounded-xl border border-[var(--border)] px-4 text-sm font-semibold text-[var(--text-secondary)]"
      >
        Cancel
      </button>
      <button
        type="submit"
        disabled={pending}
        className="h-10 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white disabled:opacity-50"
      >
        {pending ? "Saving…" : label}
      </button>
    </div>
  );
}

function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal
        className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-base font-bold text-[var(--text-primary)]">{title}</h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-[var(--text-muted)]" aria-label="Close">
            <X className="size-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function IconButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex size-9 items-center justify-center rounded-xl border border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)] disabled:opacity-40"
    >
      {children}
    </button>
  );
}
