import "server-only";

import { getCurrentProfile } from "@/lib/auth/server";
import { commRoleLabel } from "@/lib/comms/load-hub";
import { ADMIN_VIEWABLE_MAIL_ROLES, getCompanyMailConfig, isCompanyMailbox } from "@/lib/email/config";
import type { StaffMailDirectory, StaffMailMember } from "@/lib/email/types";
import type { AppRole } from "@/lib/auth/types";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasDelegationContext } from "@/lib/supabase/impersonation";

type Person = {
  id: string;
  role: string;
  employment_status: string | null;
  first_name: string | null;
  last_name: string | null;
  job_title: string | null;
  position_code?: string | null;
};

/** Staff company mailboxes an admin may view. Returns null for everyone else. */
export async function loadStaffMailDirectory(): Promise<StaffMailDirectory | null> {
  const current = await getCurrentProfile();
  if (current.status !== "authenticated" || current.profile.role !== "admin" || current.profile.mustChangePassword) return null;
  if (await hasDelegationContext()) return null;
  const config = getCompanyMailConfig();
  const admin = createAdminClient();
  if (!admin || !config.configured) return { members: [], failed: false };

  const columns = "id, role, employment_status, first_name, last_name, job_title";
  const [people, accounts] = await Promise.all([
    admin.from("profiles").select(`${columns}, position_code`).in("role", ADMIN_VIEWABLE_MAIL_ROLES).returns<Person[]>(),
    admin
      .from("comm_mail_accounts")
      .select("id, user_id, provider, email_address, status, display_name")
      .eq("provider", "imap")
      .in("status", ["connected", "error"])
      .order("updated_at", { ascending: false }),
  ]);
  const staff = people.error ? await admin.from("profiles").select(columns).in("role", ADMIN_VIEWABLE_MAIL_ROLES).returns<Person[]>() : people;
  if (staff.error || accounts.error) return { members: [], failed: true };

  const owners = new Map((staff.data ?? []).map((person) => [person.id, person]));
  const nameOf = (person: Person, fallback?: string | null) =>
    [person.first_name, person.last_name].filter((part) => part?.trim()).join(" ") || fallback || "Team member";
  const labelOf = (person: Person) =>
    person.position_code || !person.job_title?.trim()
      ? commRoleLabel({ role: person.role as AppRole, positionCode: person.position_code ?? null })
      : person.job_title.trim();

  const members: StaffMailMember[] = [];
  const seen = new Set<string>();
  for (const account of accounts.data ?? []) {
    const person = owners.get(String(account.user_id));
    if (!person || !isCompanyMailbox(account.provider, account.email_address, config.domains)) continue;
    seen.add(person.id);
    members.push({
      userId: person.id,
      name: nameOf(person, account.display_name),
      roleLabel: labelOf(person),
      mailbox: { id: String(account.id), email: String(account.email_address), status: String(account.status) },
    });
  }
  for (const person of owners.values()) {
    if (seen.has(person.id) || (person.employment_status !== "active" && person.employment_status !== "on_leave")) continue;
    members.push({ userId: person.id, name: nameOf(person), roleLabel: labelOf(person), mailbox: null });
  }

  const rank = (member: StaffMailMember) => (member.mailbox?.status === "connected" ? 0 : member.mailbox ? 1 : 2);
  members.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  return { members, failed: false };
}
