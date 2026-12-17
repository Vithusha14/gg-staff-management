/**
 * Turns raw PostgREST / Postgres errors into messages employees can act on.
 * A missing column or table almost always means a Supabase migration has not been applied yet.
 */
export const REQUIRED_MIGRATION = "20261216090000_final_position_portal_completion.sql";

export function isMissingSchemaError(message: string | null | undefined) {
  return Boolean(
    message &&
      /does not exist|schema cache|could not find the (table|'[^']+' column)|relation .* does not exist/i.test(
        message,
      ),
  );
}

export function dbErrorMessage(message: string | null | undefined, fallback = "Could not save.") {
  if (!message) return fallback;
  if (isMissingSchemaError(message)) {
    return `Database update required: apply Supabase migration ${REQUIRED_MIGRATION} (SQL Editor), then retry. (${message})`;
  }
  if (/row-level security|violates row-level security/i.test(message)) {
    return "You do not have permission to save this record.";
  }
  return message;
}
