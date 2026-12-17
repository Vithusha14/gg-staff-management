import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requireRole } from "@/lib/auth/server";
import { POSITION_CATALOG } from "@/lib/positions/catalog";
import { listCompanyPositions } from "@/lib/positions/server";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Positions & Permissions | Global Guidance",
};

export default async function AdminPositionsPage() {
  await requireRole("admin");
  const [{ rows, error }, supabase] = await Promise.all([
    listCompanyPositions(),
    createClient(),
  ]);

  const { data: assigned } = await supabase
    .from("profiles")
    .select("position_code")
    .not("position_code", "is", null);

  const counts = new Map<string, number>();
  for (const row of assigned ?? []) {
    const code = String((row as { position_code?: string }).position_code ?? "");
    if (!code) continue;
    counts.set(code, (counts.get(code) ?? 0) + 1);
  }

  const catalogFallback = POSITION_CATALOG.map((p) => ({
    code: p.code,
    name: p.name,
    department: p.department,
    reports_to_code: p.reportsTo,
    default_system_role: p.defaultSystemRole,
    description: p.description,
    sort_order: 0,
    is_active: true,
  }));

  const list = rows.length > 0 ? rows : catalogFallback;

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Super Admin"
        title="Company Positions"
        description="Twelve company positions with a configurable permission matrix. System roles stay Admin, HR Manager, Staff and Student."
        action={
          <Link
            href="/admin/positions/permissions"
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-sky-600 px-4 text-sm font-bold text-white hover:bg-sky-500"
          >
            <ShieldCheck className="size-4" aria-hidden />
            Permission matrix
          </Link>
        }
      />

      {error ? (
        <p
          role="alert"
          className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-950 dark:text-amber-100"
        >
          Position tables are not loaded yet ({error}). Apply migration{" "}
          <code className="font-mono text-xs">20261215150000_position_catalog_permissions.sql</code>{" "}
          in Supabase SQL Editor. Catalog below is shown from app defaults until then.
        </p>
      ) : null}

      <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] shadow-sm">
        <table className="w-full min-w-[48rem] text-left text-sm">
          <thead>
            <tr className="border-b border-[var(--border)] text-[11px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
              <th className="px-4 py-3">Position</th>
              <th className="px-4 py-3">Department</th>
              <th className="px-4 py-3">Default role</th>
              <th className="px-4 py-3">Reports to</th>
              <th className="px-4 py-3">Assigned</th>
              <th className="px-4 py-3">Portal</th>
            </tr>
          </thead>
          <tbody>
            {list.map((p) => {
              const def = POSITION_CATALOG.find((c) => c.code === p.code);
              return (
                <tr key={p.code} className="border-b border-[var(--border)]">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-[var(--text-primary)]">{p.name}</p>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">{p.code}</p>
                  </td>
                  <td className="px-4 py-3 text-[var(--text-secondary)]">{p.department}</td>
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-sky-800 dark:text-sky-200">
                      {p.default_system_role}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-[var(--text-secondary)]">
                    {p.reports_to_code ?? "—"}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-[var(--text-primary)]">
                    {counts.get(p.code) ?? 0}
                  </td>
                  <td className="px-4 py-3 text-xs text-[var(--text-muted)]">
                    {def?.portalPath ?? "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="text-sm text-[var(--text-muted)]">
        Assign a position on each employee from{" "}
        <Link href="/admin/staff" className="font-semibold text-sky-700 underline dark:text-sky-300">
          Staff Management
        </Link>
        . Founder &amp; CEO continues on the existing Admin Portal — no separate CEO login.
      </p>
    </div>
  );
}
