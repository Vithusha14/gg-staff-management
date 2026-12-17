/** Public URL for an uploaded profile photo. Gradient styles (`style:…`) have no image. */
export function profilePhotoUrl(avatarPath: string | null | undefined): string | null {
  if (!avatarPath || avatarPath.startsWith("style:")) return null;
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
  if (!base) return null;
  return `${base}/storage/v1/object/public/profile-photos/${avatarPath}`;
}
