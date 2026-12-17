import type { Metadata } from "next";
import Link from "next/link";
import {
  CircleAlert,
  ClipboardList,
  GitBranch,
  Plus,
  UsersRound,
  Search,
  type LucideIcon,
} from "lucide-react";

import { requireRole } from "@/lib/auth/server";
import { getLeads } from "@/lib/leads/server";
import { getLeadStatusLabel, LEAD_STATUSES } from "@/lib/leads/types";
import { createClient } from "@/lib/supabase/server";
import { EmptyState } from "@/components/dashboard/empty-state";
import { LeadImportForm } from "@/components/leads/lead-import-form";
import { LeadRemovalRequestsSection } from "@/components/leads/lead-removal-requests-section";

export const metadata: Metadata = { title: "Leads Dashboard | Global Guidance" };

export default async function AdminLeadsDashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("admin");
  const params = await searchParams;
  const searchValue = Array.isArray(params.search) ? params.search[0] ?? "" : params.search ?? "";
  const requestedStatus = Array.isArray(params.status) ? params.status[0] ?? "" : params.status ?? "";
  const status = LEAD_STATUSES.includes(requestedStatus as (typeof LEAD_STATUSES)[number])
    ? requestedStatus
    : "";
  const supabase = await createClient();
  const [total, newLeads, active, converted, lost, recent] = await Promise.all([
    supabase.from("leads").select("id", { count: "exact", head: true }),
    supabase
      .from("leads")
      .select("id", { count: "exact", head: true })
      .eq("status", "new"),
    supabase
      .from("leads")
      .select("id", { count: "exact", head: true })
      .in("status", ["contacted", "qualified"]),
    supabase
      .from("leads")
      .select("id", { count: "exact", head: true })
      .eq("status", "converted"),
    supabase
      .from("leads")
      .select("id", { count: "exact", head: true })
      .eq("status", "unqualified"),
    getLeads(
      { search: searchValue.slice(0, 100), status, source: "", assignedTo: "", sort: "newest", page: 1, pageSize: 20 },
      "admin",
      "",
    ),
  ]);
  const failed = [total, newLeads, active, converted, lost]
    .some((result) => Boolean(result.error)) || !recent.ok;

  return (
    <div className="lead-workspace space-y-5" data-lead-workspace="dashboard">
      <LeadRemovalRequestsSection detailBasePath="/admin/leads" />
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#91a7ff]">Student pipeline</p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-100">Lead Management</h2>
          <p className="mt-1 text-sm text-slate-400">All student enquiries and prospects.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/leads/centre" className="lead-chip">Open Lead Centre</Link>
          <Link href={`/api/leads.csv?${new URLSearchParams({ search: searchValue, status }).toString()}`} prefetch={false} className="lead-chip"><ClipboardList aria-hidden="true" className="size-4" /> CSV</Link>
          <Link href="/admin/leads/new" className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#6179ff] px-3 text-xs font-bold text-white hover:bg-[#5069ee]"><Plus aria-hidden="true" className="size-4" /> Add Lead</Link>
          <details className="relative">
            <summary className="lead-chip cursor-pointer list-none">Upload CSV</summary>
            <div className="absolute right-0 z-10 mt-2 w-[min(90vw,28rem)]"><LeadImportForm /></div>
          </details>
        </div>
      </div>
      <form action="/admin/leads/dashboard" method="get" className="lead-surface grid gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-[minmax(16rem,1fr)_12rem_auto_auto]">
        <label className="relative">
          <span className="sr-only">Search leads</span>
          <Search aria-hidden="true" className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500" />
          <input name="search" defaultValue={searchValue} placeholder="Search leads by name, email, phone or ID" className="lead-input pl-9" />
        </label>
        <label>
          <span className="sr-only">Filter by status</span>
          <select name="status" defaultValue={status} className="lead-input">
            <option value="">All statuses</option>
            {LEAD_STATUSES.map((item) => <option key={item} value={item}>{getLeadStatusLabel(item)}</option>)}
          </select>
        </label>
        <button type="submit" className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-700 px-4 text-sm font-semibold text-slate-200 hover:bg-slate-800">Apply</button>
        <Link href="/admin/leads/dashboard" className="inline-flex h-10 items-center justify-center rounded-lg px-3 text-sm font-semibold text-slate-400 hover:bg-slate-800">Reset</Link>
      </form>
      {failed ? (
        <p role="alert" className="rounded-xl border border-red-900 bg-red-950 px-4 py-3 text-sm text-red-200">
          Lead metrics could not be loaded. Confirm the database connection and access policies.
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <DashboardMetric label="Total" value={total.count ?? 0} icon={ClipboardList} accent="blue" />
          <DashboardMetric label="New" value={newLeads.count ?? 0} icon={CircleAlert} accent="blue" />
          <DashboardMetric label="Active" value={active.count ?? 0} icon={UsersRound} accent="purple" />
          <DashboardMetric label="Converted" value={converted.count ?? 0} icon={GitBranch} accent="green" />
          <DashboardMetric label="Lost / Unqualified" value={lost.count ?? 0} icon={CircleAlert} accent="amber" />
        </div>
      )}
      {recent.ok && recent.leads.length ? (
        <section className="lead-surface overflow-hidden rounded-xl border border-slate-200">
          <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
            <div>
              <h2 className="text-sm font-bold text-slate-100">Recent leads</h2>
              <p className="mt-1 text-xs text-slate-400">Latest records from the lead database.</p>

export const instant = false;
            </div>
            <Link href="/admin/leads/centre" className="lead-chip">View all</Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-[#0d1421] text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">
                <tr>
                  <th className="px-5 py-3">Lead ID</th>
                  <th className="px-5 py-3">Student</th>
                  <th className="px-5 py-3">Contact</th>
                  <th className="px-5 py-3">Course</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {recent.leads.map((lead) => (
                  <tr key={lead.id} className="hover:bg-[#151e2f]">
                    <td className="px-5 py-3 font-mono text-[10px] text-slate-400" title={lead.id}>{lead.id.slice(0, 8).toUpperCase()}</td>
                    <td className="px-5 py-3">
                      <Link href={`/admin/leads/${lead.id}`} className="font-semibold text-slate-100 hover:text-[#91a7ff]">{lead.student_name}</Link>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-400">{lead.student_email || lead.student_phone || "Not recorded"}</td>
                    <td className="px-5 py-3 text-slate-300">{lead.course_interest || "Not specified"}</td>
                    <td className="px-5 py-3"><span className="rounded-full border border-[#344267] bg-[#19233a] px-2.5 py-1 text-[11px] font-semibold text-[#b8c5e0]">{getLeadStatusLabel(lead.status)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : recent.ok ? (
        <EmptyState title="No leads yet" description="Lead records will appear here after an Admin creates or imports them." />
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Link href="/admin/leads/distribution" className="lead-chip">Lead distribution</Link>
        <Link href="/admin/leads/red-flags" className="lead-chip">Red flags</Link>
        <Link href="/admin/leads/pipeline" className="lead-chip">Pipeline</Link>
        <Link href="/admin/leads/follow-ups" className="lead-chip">Follow-ups</Link>
      </div>
    </div>
  );
}

function DashboardMetric({
  label,
  value,
  icon: Icon,
  accent,
}: {
  label: string;
  value: number;
  icon: LucideIcon;
  accent: "blue" | "purple" | "green" | "amber";
}) {
  const accentClasses = {
    blue: "before:bg-[#6179ff]",
    purple: "before:bg-[#a855f7]",
    green: "before:bg-[#19a974]",
    amber: "before:bg-[#e88a22]",
  }[accent];

  return (
    <article className={`lead-surface relative overflow-hidden rounded-xl border border-slate-200 p-4 before:absolute before:left-0 before:right-0 before:top-0 before:h-[2px] ${accentClasses}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-3xl font-bold tracking-tight text-slate-100">{value}</p>
          <p className="mt-1 text-xs text-slate-400">{label}</p>
        </div>
        <Icon aria-hidden="true" className="size-4 text-slate-500" />
      </div>
    </article>
  );
}
