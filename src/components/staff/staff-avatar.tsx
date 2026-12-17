import { profilePhotoUrl } from "@/lib/profile/photo";

function initials(name: string) {
  return (
    name
      .split(/[\s\-_]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "?"
  );
}

export function StaffAvatar({
  name,
  avatarPath,
  large = false,
}: {
  name: string;
  avatarPath?: string | null;
  large?: boolean;
}) {
  const url = profilePhotoUrl(avatarPath);
  const size = large ? "size-14 text-lg" : "size-10 text-sm";
  if (url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt=""
        className={`${size} shrink-0 rounded-full object-cover ring-1 ring-slate-200`}
      />
    );
  }
  return (
    <div
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-sky-100 to-indigo-100 font-bold text-sky-900 ring-1 ring-slate-200 ${size}`}
    >
      {initials(name)}
    </div>
  );
}
