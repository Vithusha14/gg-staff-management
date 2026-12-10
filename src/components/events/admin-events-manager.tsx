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
  "h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500";
const labelCls = "mb-1 block text-[11px] font-medium text-slate-500";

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
    <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-3 text-sm text-amber-950">
      <p className="font-semibold">Database table missing</p>
      <p className="mt-1 text-xs leading-5 text-amber-900/90">
        Run the setup SQL once in Supabase → SQL Editor, then refresh this page.
      </p>
      {detail ? (
        <p className="mt-1 font-mono text-[10px] text-amber-800/80">{detail}</p>
      ) : null}
      <button
        type="button"
        onClick={() => void copySql()}
        className="mt-2 inline-flex h-8 items-center gap-1.5 rounded-md border border-amber-400 bg-white px-2.5 text-xs font-semibold text-amber-950 hover:bg-amber-100"
      >
        {copied ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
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
    <div className="mx-auto max-w-3xl space-y-4">
      {missingTable ? (
        <SetupMissingBanner detail={loadError} />
      ) : loadError ? (
        <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          Could not load events: {loadError}
        </p>
      ) : null}

      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">
            {editingId ? "Edit event" : "New event"}
          </h2>
          {editingId ? (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs font-medium text-slate-500 hover:text-slate-800"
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
              <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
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
                  className="inline-flex h-9 items-center gap-1 rounded-md border border-slate-200 px-2 text-xs text-slate-500 hover:text-rose-700"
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
                  className="h-9 w-9 rounded-md border border-slate-200 object-cover"
                />
              ) : null}
            </div>
          </div>

          {editingId ? (
            <label className="flex items-center gap-2 sm:col-span-2">
              <input
                type="checkbox"
                className="size-3.5 rounded border-slate-300"
                checked={form.isActive}
                onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
              />
              <span className="text-xs text-slate-600">Active</span>
            </label>
          ) : (
            <div className="hidden sm:col-span-2 sm:block" />
          )}

          <div className="flex justify-end sm:col-span-6">
            <button
              type="button"
              disabled={pending || missingTable}
              onClick={submit}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-sky-700 px-4 text-sm font-semibold text-white hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-50"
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
              notice.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800"
            }`}
          >
            {notice.text}
          </p>
        ) : null}
      </section>

      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
          <h2 className="text-sm font-semibold text-slate-900">Events</h2>
          <span className="text-[11px] text-slate-400">{sorted.length}</span>
        </div>

        {missingTable ? (
          <p className="px-3 py-6 text-center text-xs text-slate-500">
            Table not ready yet — use Copy setup SQL above.
          </p>
        ) : sorted.length === 0 ? (
          <p className="px-3 py-6 text-center text-xs text-slate-500">No events yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {sorted.map((event) => (
              <li
                key={event.id}
                className="flex items-start gap-3 px-3 py-2.5 hover:bg-slate-50/80"
              >
                {event.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={event.image_url}
                    alt=""
                    className="mt-0.5 size-10 shrink-0 rounded-md border border-slate-200 object-cover"
                  />
                ) : (
                  <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-md border border-dashed border-slate-200 text-slate-300">
                    <ImagePlus className="size-4" />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <p className="truncate text-sm font-medium text-slate-900">{event.title}</p>
                    {!event.is_active ? (
                      <span className="text-[10px] uppercase tracking-wide text-slate-400">
                        inactive
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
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
                    <p className="mt-0.5 truncate text-xs text-slate-400">{event.description}</p>
                  ) : null}
                </div>
                <div className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    title="Edit"
                    className="inline-flex size-8 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-white hover:text-sky-700"
                    onClick={() => startEdit(event)}
                  >
                    <Pencil className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Delete"
                    className="inline-flex size-8 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-white hover:text-rose-700"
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
