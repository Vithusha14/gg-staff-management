"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Camera, Trash2 } from "lucide-react";
import { removeProfilePhoto, uploadProfilePhoto } from "@/lib/profile/actions";
import { StaffAvatar } from "@/components/staff/staff-avatar";

export function ProfilePhotoUpload({
  name,
  userId,
  initialUrl,
  large = false,
  avatarStyle,
}: {
  name: string;
  /** Set when an admin or HR manager uploads for someone else. */
  userId?: string;
  initialUrl?: string | null;
  large?: boolean;
  avatarStyle?: string;
}) {
  const router = useRouter();
  const [url, setUrl] = useState(initialUrl ?? null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    setUrl(initialUrl ?? null);
  }, [initialUrl]);

  function upload(file: File) {
    const body = new FormData();
    body.set("file", file);
    if (userId) body.set("userId", userId);
    setError(null);
    setNotice(null);
    start(async () => {
      const res = await uploadProfilePhoto(body);
      if (!res.ok || !res.photoUrl) {
        setError(res.message);
        return;
      }
      setUrl(res.photoUrl);
      setNotice(res.message);
      router.refresh();
    });
  }

  function remove() {
    const body = new FormData();
    if (userId) body.set("userId", userId);
    if (avatarStyle) body.set("avatarStyle", avatarStyle);
    setError(null);
    setNotice(null);
    start(async () => {
      const res = await removeProfilePhoto(body);
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setUrl(null);
      setNotice(res.message);
      router.refresh();
    });
  }

  return (
    <div className="flex items-center gap-3">
      <label className="group relative cursor-pointer">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={url}
            alt=""
            className={`${large ? "size-16" : "size-14"} rounded-full object-cover ring-1 ring-[var(--border)]`}
          />
        ) : (
          <StaffAvatar name={name} large={large} />
        )}
        <span className="absolute inset-0 grid place-items-center rounded-full bg-slate-900/0 text-white opacity-0 transition group-hover:bg-slate-900/45 group-hover:opacity-100">
          <Camera className="size-4" aria-hidden />
        </span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          disabled={pending}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            upload(file);
          }}
        />
        <span className="sr-only">{pending ? "Updating photo" : "Update profile photo"}</span>
      </label>
      <div className="min-w-0">
        <p className="text-xs font-semibold text-[var(--text-secondary)]">
          {pending ? "Updating…" : "Profile photo"}
        </p>
        <p className="text-[11px] text-[var(--text-muted)]">JPG, PNG or WebP, up to 2 MB.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--border)] bg-[color-mix(in_srgb,var(--bg-surface)_80%,transparent)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:border-sky-400/50">
            <Camera className="size-3.5" aria-hidden />
            Update photo
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              disabled={pending}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                upload(file);
              }}
            />
          </label>
          <button
            type="button"
            onClick={remove}
            disabled={pending || !url}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:border-rose-300 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Trash2 className="size-3.5" aria-hidden />
            Remove photo
          </button>
        </div>
        {notice ? (
          <p role="status" className="mt-1 text-xs font-medium text-emerald-700">
            {notice}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="mt-1 text-xs font-medium text-rose-600">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
