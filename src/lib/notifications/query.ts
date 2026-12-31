export function isMissingClearedAt(error: { code?: string; message?: string } | null | undefined) {
  if (!error) return false;
  return /cleared_at|42703|PGRST204/i.test(`${error.code ?? ""} ${error.message ?? ""}`);
}
