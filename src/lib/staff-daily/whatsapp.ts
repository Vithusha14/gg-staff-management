import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type WhatsAppContact = {
  id: string;
  role: "hr_manager" | "admin";
  name: string;
  phone: string; // digits only, with country code
  label: string;
};

/** Normalize local LK / international numbers to WhatsApp digits (no +). */
export function normalizeWhatsAppPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let digits = String(raw).replace(/\D/g, "");
  if (!digits) return null;

  // Sri Lanka local: 07xxxxxxxx -> 947xxxxxxxx
  if (digits.length === 10 && digits.startsWith("0")) {
    digits = `94${digits.slice(1)}`;
  }
  // Missing country code but looks like LK mobile without leading 0: 7xxxxxxxx
  if (digits.length === 9 && digits.startsWith("7")) {
    digits = `94${digits}`;
  }
  // Already 94...
  if (digits.length < 10) return null;
  return digits;
}

export async function getReportWhatsAppContacts(opts?: {
  /** When HR submits their own report, only Admin reviewers are listed. */
  reviewersOnly?: "admin" | "hr_and_admin";
}): Promise<WhatsAppContact[]> {
  const contacts: WhatsAppContact[] = [];
  const seen = new Set<string>();
  const reviewersOnly = opts?.reviewersOnly ?? "hr_and_admin";
  const includeHr = reviewersOnly !== "admin";

  const pushEnv = (role: "hr_manager" | "admin", envKey: string, label: string) => {
    if (role === "hr_manager" && !includeHr) return;
    const phone = normalizeWhatsAppPhone(process.env[envKey] ?? null);
    if (!phone || seen.has(phone)) return;
    seen.add(phone);
    contacts.push({
      id: `env-${role}`,
      role,
      name: label,
      phone,
      label: `${label} (configured)`,
    });
  };

  if (includeHr) pushEnv("hr_manager", "NEXT_PUBLIC_HR_WHATSAPP", "HR");
  pushEnv("admin", "NEXT_PUBLIC_ADMIN_WHATSAPP", "Admin");

  // Prefer service role so staff can still get HR/Admin phones (RLS blocks profile select).
  const admin = createAdminClient();
  const client = admin ?? (await createClient());

  const roles = includeHr ? ["hr_manager", "admin"] : ["admin"];
  const { data } = await client
    .from("profiles")
    .select("id, role, first_name, last_name, phone")
    .in("role", roles)
    .in("employment_status", ["active", "on_leave"])
    .not("phone", "is", null)
    .limit(20);

  for (const row of (data ?? []) as Array<{
    id: string;
    role: string;
    first_name: string | null;
    last_name: string | null;
    phone: string | null;
  }>) {
    if (row.role !== "hr_manager" && row.role !== "admin") continue;
    if (row.role === "hr_manager" && !includeHr) continue;
    const phone = normalizeWhatsAppPhone(row.phone);
    if (!phone || seen.has(phone)) continue;
    seen.add(phone);
    const name = [row.first_name, row.last_name].filter(Boolean).join(" ").trim() || (row.role === "admin" ? "Admin" : "HR");
    contacts.push({
      id: row.id,
      role: row.role,
      name,
      phone,
      label: `${name} · ${row.role === "admin" ? "Admin" : "HR"}`,
    });
  }

  return contacts;
}
