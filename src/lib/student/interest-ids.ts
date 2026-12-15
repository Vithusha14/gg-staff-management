/** Shared id helpers for student favourites / expressed interests (safe for client). */

export function universityInterestId(university: string) {
  const slug = university
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `uni:${slug || "unknown"}`;
}
