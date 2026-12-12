"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, ImagePlus, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import {
  createCompanyEventAction,
  deleteCompanyEventAction,
  updateCompanyEventAction,
} from "@/app/admin/events/actions";
import { COMPANY_EVENTS_SETUP_SQL } from "@/lib/events/setup-sql";
import { AUDIENCE_LABELS, type CompanyEvent, type EventAudience } from "@/lib/events/types";

const field =
  "h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg-card)] px-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]";
const labelCls = "mb-1 block text-[11px] font-medium text-[var(--text-muted)]";
const panel = "rounded-lg border border-[var(--border)] bg-[var(--bg-surface)]";
const ghostBtn =
  "inline-flex h-9 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg-card)] px-2.5 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--accent)] hover:bg-[var(--bg-elevated)]";
const iconBtn =
  "inline-flex size-8 items-center justify-center rounded-md border border-[var(--border)] text-[var(--text-muted)] transition hover:border-[var(--accent)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]";

function toLocalInput(iso: string | null | undefined) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const emptyForm = {
  title: "",
  description: "",
  location: "",
  startsAt: "",
  endsAt: "",
  audience: "all" as EventAudience,
  isActive: true,
};

function SetupMissingBanner({ detail }: { detail?: string | null }) {
  const [copied, setCopied] = useState(false);

  async function copySql() {
    try {
      await navigator.clipboard.writeText(COMPANY_EVENTS_SETUP_SQL);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="rounded-lg border border-[color-mix(in_srgb,var(--warning)_45%,var(--border))] bg-[color-mix(in_srgb,var(--warning)_12%,var(--bg-surface))] px-3 py-3 text-sm text-[var(--text-primary)]">
      <p className="font-semibold">Database table missing</p>
      <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">
        Run the setup SQL once in Supabase → SQL Editor, then refresh this page.
      </p>
      {detail ? (
        <p className="mt-1 font-mono text-[10px] text-[var(--text-muted)]">{detail}</p>
      ) : null}
      <button type="button" onClick={() => void copySql()} className={`${ghostBtn} mt-2`}>
        {copied ? <Check className="size-3.5 text-[var(--success)]" /> : <Copy className="size-3.5" />}
        {copied ? "Copied" : "Copy setup SQL"}
      </button>
    </div>
  );
}

export function AdminEventsManager({
  initialEvents,
  loadError,
  missingTable = false,
}: {
  initialEvents: CompanyEvent[];
  loadError?: string | null;
  missingTable?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [existingImageUrl, setExistingImageUrl] = useState<string | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const sorted = useMemo(
    () =>
      [...initialEvents].sort(
        (a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime(),
      ),
    [initialEvents],
  );

  function clearImagePicker() {
    setImageFile(null);
    if (imagePreview?.startsWith("blob:")) URL.revokeObjectURL(imagePreview);
    setImagePreview(null);
  }

  function startEdit(event: CompanyEvent) {
    setEditingId(event.id);
    setForm({
      title: event.title,
      description: event.description ?? "",
      location: event.location ?? "",
      startsAt: toLocalInput(event.starts_at),
      endsAt: toLocalInput(event.ends_at),
      audience: event.audience,
      isActive: event.is_active,
    });
    setExistingImageUrl(event.image_url);
    setRemoveImage(false);
    clearImagePicker();
    setNotice(null);
  }

  function resetForm() {
    setEditingId(null);
    setForm(emptyForm);
    setExistingImageUrl(null);
    setRemoveImage(false);
    clearImagePicker();
  }

  function onPickImage(file: File | null) {
    if (!file) {
      clearImagePicker();
      return;
    }
    if (!file.type.startsWith("image/")) {
      setNotice({ ok: false, text: "Choose an image file (JPG, PNG, WEBP, GIF)." });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setNotice({ ok: false, text: "Image must be 5MB or smaller." });
      return;
    }
    clearImagePicker();
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
    setRemoveImage(false);
  }

  function submit() {
    setNotice(null);

    if (form.endsAt && form.startsAt && new Date(form.endsAt) < new Date(form.startsAt)) {
      setNotice({ ok: false, text: "End time must be after start time." });
      return;
    }

    startTransition(async () => {
      const fd = new FormData();
      fd.set("title", form.title);
      fd.set("description", form.description);
      fd.set("location", form.location);
      fd.set("startsAt", form.startsAt);
      fd.set("endsAt", form.endsAt);
      fd.set("audience", form.audience);
      if (imageFile) fd.set("image", imageFile);

      let res;
      if (editingId) {
        fd.set("id", editingId);
        fd.set("isActive", form.isActive ? "true" : "false");
        if (removeImage) fd.set("removeImage", "1");
        res = await updateCompanyEventAction(fd);
      } else {
        res = await createCompanyEventAction(fd);
      }

      setNotice({ ok: res.ok, text: res.message });
      if (res.ok) {
        resetForm();
        router.refresh();
      }
    });
  }

  function remove(id: string) {
    if (!window.confirm("Delete this event?")) return;
    startTransition(async () => {
      const res = await deleteCompanyEventAction(id);
      setNotice({ ok: res.ok, text: res.message });
      if (res.ok) {
        if (editingId === id) resetForm();
        router.refresh();
      }
    });
  }

  const showImage = imagePreview || (!removeImage && existingImageUrl);

  return (
    <div className="mx-auto max-w-3xl space-y-4 text-[var(--text-primary)]">
      {missingTable ? (
        <SetupMissingBanner detail={loadError} />
      ) : loadError ? (
        <p
          role="alert"
          className="rounded-lg border border-[color-mix(in_srgb,var(--danger)_40%,var(--border))] bg-[color-mix(in_srgb,var(--danger)_12%,var(--bg-surface))] px-3 py-2 text-xs text-[var(--text-primary)]"
        >
          Could not load events: {loadError}
        </p>
      ) : null}

      <section className={`${panel} p-4`}>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            {editingId ? "Edit event" : "New event"}
          </h2>
          {editingId ? (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              Cancel
            </button>
          ) : null}
        </div>

        <div className="grid gap-2.5 sm:grid-cols-6">
          <label className="sm:col-span-4">
            <span className={labelCls}>Title</span>
            <input
              className={field}
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              placeholder="Team briefing"
            />
          </label>
          <label className="sm:col-span-2">
            <span className={labelCls}>Audience</span>
            <select
              className={field}
              value={form.audience}
              onChange={(e) =>
                setForm((f) => ({ ...f, audience: e.target.value as EventAudience }))
              }
            >
              {(Object.keys(AUDIENCE_LABELS) as EventAudience[]).map((key) => (
                <option key={key} value={key}>
                  {AUDIENCE_LABELS[key]}
                </option>
              ))}
            </select>
          </label>

          <label className="sm:col-span-2">
            <span className={labelCls}>Starts</span>
            <input
              type="datetime-local"
              className={field}
              value={form.startsAt}
              onChange={(e) => setForm((f) => ({ ...f, startsAt: e.target.value }))}
            />
          </label>
          <label className="sm:col-span-2">
            <span className={labelCls}>Ends</span>
            <input
              type="datetime-local"
              className={field}
              value={form.endsAt}
              onChange={(e) => setForm((f) => ({ ...f, endsAt: e.target.value }))}
            />
          </label>
          <label className="sm:col-span-2">
            <span className={labelCls}>Location</span>
            <input
              className={field}
              value={form.location}
              onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
              placeholder="Office / Zoom"
            />
          </label>

          <label className="sm:col-span-6">
            <span className={labelCls}>Notes</span>
            <input
              className={field}
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              placeholder="Optional short note"
            />
          </label>

          <div className="sm:col-span-4">
            <span className={labelCls}>Image (optional)</span>
            <div className="flex items-center gap-2">
              <label className={`${ghostBtn} cursor-pointer`}>
                <ImagePlus className="size-3.5" />
                {showImage ? "Change" : "Add image"}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="sr-only"
                  onChange={(e) => onPickImage(e.target.files?.[0] ?? null)}
                />
              </label>
              {showImage ? (
                <button
                  type="button"
                  className="inline-flex h-9 items-center gap-1 rounded-md px-2 text-xs text-[var(--text-muted)] transition hover:text-[var(--danger)]"
                  onClick={() => {
                    clearImagePicker();
                    setRemoveImage(true);
                    setExistingImageUrl(null);
                  }}
                >
                  <X className="size-3.5" /> Remove
                </button>
              ) : null}
              {showImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={imagePreview || existingImageUrl || ""}
                  alt=""
                  className="h-9 w-9 rounded-md border border-[var(--border)] object-cover"
                />
              ) : null}
            </div>
          </div>

          {editingId ? (
            <label className="flex items-center gap-2 sm:col-span-2">
              <input
                type="checkbox"
                className="size-3.5 rounded border-[var(--border)]"
                checked={form.isActive}
                onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
              />
              <span className="text-xs text-[var(--text-muted)]">Active</span>
            </label>
          ) : (
            <div className="hidden sm:col-span-2 sm:block" />
          )}

          <div className="flex justify-end sm:col-span-6">
            <button
              type="button"
              disabled={pending || missingTable}
              onClick={submit}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-[var(--accent)] px-4 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {pending ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
              {editingId ? "Save" : "Add event"}
            </button>
          </div>
        </div>

        {notice ? (
          <p
            role={notice.ok ? "status" : "alert"}
            className={`mt-2.5 rounded-md px-2.5 py-1.5 text-xs ${
              notice.ok
                ? "bg-[color-mix(in_srgb,var(--success)_14%,var(--bg-elevated))] text-[var(--success)]"
                : "bg-[color-mix(in_srgb,var(--danger)_14%,var(--bg-elevated))] text-[var(--danger)]"
            }`}
          >
            {notice.text}
          </p>
        ) : null}
      </section>

      <section className={`overflow-hidden ${panel}`}>
        <div className="flex items-center justify-between border-b border-[var(--border)] px-3 py-2">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Events</h2>
          <span className="text-[11px] text-[var(--text-muted)]">{sorted.length}</span>
        </div>

        {missingTable ? (
          <p className="px-3 py-6 text-center text-xs text-[var(--text-muted)]">
            Table not ready yet - use Copy setup SQL above.
          </p>
        ) : sorted.length === 0 ? (
          <p className="px-3 py-6 text-center text-xs text-[var(--text-muted)]">No events yet.</p>
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {sorted.map((event) => (
              <li
                key={event.id}
                className="flex items-start gap-3 px-3 py-2.5 transition hover:bg-[var(--bg-elevated)]"
              >
                {event.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={event.image_url}
                    alt=""
                    className="mt-0.5 size-10 shrink-0 rounded-md border border-[var(--border)] object-cover"
                  />
                ) : (
                  <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-md border border-dashed border-[var(--border)] text-[var(--text-muted)]">
                    <ImagePlus className="size-4" />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                      {event.title}
                    </p>
                    {!event.is_active ? (
                      <span className="text-[10px] uppercase tracking-wide text-[var(--text-muted)]">
                        inactive
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                    {new Date(event.starts_at).toLocaleString("en-LK", {
                      timeZone: "Asia/Colombo",
                      day: "2-digit",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                    {event.location ? ` · ${event.location}` : ""}
                    {` · ${AUDIENCE_LABELS[event.audience]}`}
                  </p>
                  {event.description ? (
                    <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
                      {event.description}
                    </p>
                  ) : null}
                </div>
                <div className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    title="Edit"
                    className={iconBtn}
                    onClick={() => startEdit(event)}
                  >
                    <Pencil className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Delete"
                    className={`${iconBtn} hover:border-[var(--danger)] hover:text-[var(--danger)]`}
                    onClick={() => remove(event.id)}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
