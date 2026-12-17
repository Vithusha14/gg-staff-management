import { Suspense } from "react";
import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { PoliciesView, type TeamAckRow } from "./policies-view";
import { SIGNABLE } from "./policy-content";

export const instant = false;

export const metadata: Metadata = {
  title: "HR Policies | Global Guidance",
};

type Row = Record<string, unknown>;

function str(row: Row, keys: string[]): string | null {
  for (const k of keys) {
    const v = row[k];
    if (typeof v === "string" && v.trim() !== "") return v.trim();
  }
  return null;
}

type AckRow = {
  user_id: string;
  policy_code: string;
  policy_version: string;
  acknowledged_at: string;
};

function PoliciesSkeleton() {
  return (
    <div className="animate-pulse space-y-4" aria-busy="true">
      <div className="h-8 w-48 rounded-lg bg-white/5" />
      <div className="h-4 w-96 max-w-full rounded bg-white/5" />
      <div className="flex gap-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-9 w-32 rounded-full bg-white/5" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
        <div className="h-72 rounded-xl bg-white/5" />
        <div className="h-[28rem] rounded-xl bg-white/5" />
      </div>
    </div>
  );
}

async function PoliciesContent() {
  const profile = await requireRole("hr_manager");
  const supabase = await createClient();

  const [ackRes, profilesRes] = await Promise.all([
    supabase
      .from("hr_policy_acknowledgements")
      .select("user_id, policy_code, policy_version, acknowledged_at"),
    supabase.from("profiles").select("*"),
  ]);

  // Only count acknowledgements of the CURRENT version of each signable policy.
  const currentAcks = ((ackRes.data ?? []) as AckRow[]).filter((r) =>
    SIGNABLE.some((p) => p.code === r.policy_code && p.version === r.policy_version),
  );

  const myAcks: Record<string, string> = {};
  const byUser = new Map<string, { codes: Set<string>; last: string | null }>();

  for (const r of currentAcks) {
    if (r.user_id === profile.id) myAcks[r.policy_code] = r.acknowledged_at;
    const entry = byUser.get(r.user_id) ?? { codes: new Set<string>(), last: null };
    entry.codes.add(r.policy_code);
    if (!entry.last || r.acknowledged_at > entry.last) entry.last = r.acknowledged_at;
    byUser.set(r.user_id, entry);
  }

  const team: TeamAckRow[] = ((profilesRes.data ?? []) as Row[])
    .filter((r) => {
      const role = str(r, ["role"]);
      const status = str(r, ["employment_status", "status"]);
      return (
        (role === "staff" || role === "hr_manager") && (status === null || status === "active")
      );
    })
    .map((r) => {
      const id = String(r.id);
      const entry = byUser.get(id);
      return {
        id,
        name: str(r, ["full_name", "name", "display_name"]) ?? "Unnamed",
        title: str(r, ["job_title", "designation", "position"]),
        done: entry?.codes.size ?? 0,
        last: entry?.last ?? null,
      };
    })
    .sort((a, b) => a.done - b.done || a.name.localeCompare(b.name));

  return (
    <PoliciesView
      myAcks={myAcks}
      team={team}
      ackError={ackRes.error ? ackRes.error.message : null}
    />
  );
}

export default function HrPoliciesPage() {
  return (
    <Suspense fallback={<PoliciesSkeleton />}>
      <PoliciesContent />
    </Suspense>
  );
}