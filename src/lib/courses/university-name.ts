export function normalizeUniversityName(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\(.*?\)/g, " ")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function universityNamesMatch(left: string, right: string) {
  const a = normalizeUniversityName(left);
  const b = normalizeUniversityName(right);
  return Boolean(a) && a === b;
}
