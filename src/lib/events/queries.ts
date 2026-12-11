import "server-only";

import { createClient } from "@/lib/supabase/server";
import type { AppRole } from "@/lib/auth/types";
import { EVENT_IMAGE_BUCKET, type CompanyEvent, type EventAudience } from "./types";

function audiencesForRole(role: AppRole): EventAudience[] {
  if (role === "admin") return ["all", "staff", "hr", "admin"];
  if (role === "hr_manager") return ["all", "hr", "staff"];
  return ["all", "staff"];
}

const EVENT_COLUMNS =
  "id, title, description, location, image_path, starts_at, ends_at, audience, created_by, alert_sent_at, is_active, created_at, updated_at";

async function withImageUrls(
  supabase: Awaited<ReturnType<typeof createClient>>,
  rows: Array<Omit<CompanyEvent, "image_url"> & { image_path?: string | null }>,
): Promise<CompanyEvent[]> {
  return Promise.all(
    rows.map(async (row) => {
      const image_path = row.image_path ?? null;
      let image_url: string | null = null;
      if (image_path) {
        // Prefer signed URL so private buckets still return the uploaded image.
        const signed = await supabase.storage
          .from(EVENT_IMAGE_BUCKET)
          .createSignedUrl(image_path, 60 * 60 * 12);
        if (signed.data?.signedUrl) {
          image_url = signed.data.signedUrl;
        } else {
          const { data } = supabase.storage.from(EVENT_IMAGE_BUCKET).getPublicUrl(image_path);
          image_url = data.publicUrl;
        }
      }
      return { ...row, image_path, image_url };
    }),
  );
}

function isMissingTable(message: string) {
  return /relation|does not exist|schema cache|could not find the table/i.test(message);
}

export async function listUpcomingEvents(opts: {
  role: AppRole;
  limit?: number;
  includePastHours?: number;
}): Promise<{ ok: true; events: CompanyEvent[] } | { ok: false; message: string; missingTable?: boolean }> {
  const supabase = await createClient();
  const since = new Date(
    Date.now() - (opts.includePastHours ?? 0) * 60 * 60 * 1000,
  ).toISOString();
  const audiences = audiencesForRole(opts.role);

  let query = supabase
    .from("company_events")
    .select(EVENT_COLUMNS)
    .eq("is_active", true)
    .gte("starts_at", since)
    .order("starts_at", { ascending: true })
    .limit(opts.limit ?? 50);

  if (opts.role !== "admin") {
    query = query.in("audience", audiences);
  }

  const { data, error } = await query;
  if (error) {
    // Retry without image_path if column not migrated yet.
    if (/image_path/i.test(error.message)) {
      const fallback = await supabase
        .from("company_events")
        .select(
          "id, title, description, location, starts_at, ends_at, audience, created_by, alert_sent_at, is_active, created_at, updated_at",
        )
        .eq("is_active", true)
        .gte("starts_at", since)
        .order("starts_at", { ascending: true })
        .limit(opts.limit ?? 50);
      if (!fallback.error) {
        const rows = ((fallback.data ?? []) as Array<Omit<CompanyEvent, "image_url" | "image_path">>).map(
          (r) => ({ ...r, image_path: null }),
        );
        return { ok: true, events: await withImageUrls(supabase, rows) };
      }
    }
    console.error("company_events query failed", error.message);
    return {
      ok: false,
      message: error.message,
      missingTable: isMissingTable(error.message),
    };
  }
  return {
    ok: true,
    events: await withImageUrls(supabase, (data ?? []) as Array<Omit<CompanyEvent, "image_url">>),
  };
}

export async function listAllEventsForAdmin(): Promise<
  { ok: true; events: CompanyEvent[] } | { ok: false; message: string; missingTable?: boolean }
> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("company_events")
    .select(EVENT_COLUMNS)
    .order("starts_at", { ascending: false })
    .limit(200);

  if (error) {
    if (/image_path/i.test(error.message)) {
      const fallback = await supabase
        .from("company_events")
        .select(
          "id, title, description, location, starts_at, ends_at, audience, created_by, alert_sent_at, is_active, created_at, updated_at",
        )
        .order("starts_at", { ascending: false })
        .limit(200);
      if (!fallback.error) {
        const rows = ((fallback.data ?? []) as Array<Omit<CompanyEvent, "image_url" | "image_path">>).map(
          (r) => ({ ...r, image_path: null }),
        );
        return { ok: true, events: await withImageUrls(supabase, rows) };
      }
    }
    console.error("company_events admin query failed", error.message);
    return {
      ok: false,
      message: error.message,
      missingTable: isMissingTable(error.message),
    };
  }
  return {
    ok: true,
    events: await withImageUrls(supabase, (data ?? []) as Array<Omit<CompanyEvent, "image_url">>),
  };
}
