"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Camera } from "lucide-react";
import { uploadProfilePhoto } from "@/lib/profile/actions";
import { StaffAvatar } from "@/components/staff/staff-avatar";

export function ProfilePhotoUpload({
  name,
  userId,
  initialUrl,
  large = false,
}: {
  name: string;
  /** Set when an admin or HR manager uploads for someone else. */
  userId?: string;
  initialUrl?: string | null;
  large?: boolean;
}) {
  const router = useRouter();
  const [url, setUrl] = useState(initialUrl ?? null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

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
            const body = new FormData();
            body.set("file", file);
            if (userId) body.set("userId", userId);
            setError(null);
            start(async () => {
              const res = await uploadProfilePhoto(body);
              if (!res.ok || !res.photoUrl) {
                setError(res.message);
                return;
              }
              setUrl(res.photoUrl);
              router.refresh();
            });
          }}
        />
        <span className="sr-only">{pending ? "Uploading photo" : "Upload profile photo"}</span>
      </label>
      <div className="min-w-0">
        <p className="text-xs font-semibold text-[var(--text-secondary)]">
          {pending ? "Uploading…" : "Profile photo"}
        </p>
        <p className="text-[11px] text-[var(--text-muted)]">JPG, PNG or WebP, up to 2 MB.</p>
        {error ? (
          <p role="alert" className="mt-1 text-xs font-medium text-rose-600">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
