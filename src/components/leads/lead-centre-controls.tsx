"use client";

import {
  useCallback,
  useEffect,
  useState,
  useTransition,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Download, Filter, Flag, Plus, Upload } from "lucide-react";
import type { StaffAssignee } from "@/lib/leads/types";
import { getAssigneeName } from "@/lib/leads/types";

type SearchParams = Record<string, string>;

function useLeadCentreQuery(currentParams: SearchParams) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();

  const updateParams = useCallback((updates: Record<string, string | null>) => {
    const params = new URLSearchParams(currentParams);
    for (const [key, value] of Object.entries(updates)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    params.delete("page");
    const query = params.toString();
    startTransition(() => {
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    });
  }, [currentParams, pathname, router]);

  return { pending, updateParams };
}

function ActionButton({
  children,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={`inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 text-xs font-semibold text-[var(--text-primary)] transition hover:border-sky-400 hover:bg-sky-50 disabled:opacity-50 ${className}`}
    >
      {children}
    </button>
  );
}

export function LeadCentreHeader({
  currentParams,
  createLeadForm,
  importForm,
  createLeadHref,
  showAdminTools = true,
}: {
  currentParams: SearchParams;
  createLeadForm: ReactNode;
  importForm: ReactNode;
  createLeadHref?: string;
  showAdminTools?: boolean;
}) {
  const csvParams = new URLSearchParams(currentParams);
  return (
    <header className="flex flex-col justify-between gap-4 xl:flex-row xl:items-center">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">Lead Centre</h2>
        <p className="mt-1 max-w-3xl text-xs leading-5 text-[var(--text-secondary)]">
          Every enquiry with its full history - click a lead to open its profile, timeline, notes, payments, calls and more
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {showAdminTools ? (
          <Link href={`/api/leads.csv?${csvParams.toString()}`} prefetch={false} className="lead-chip">
            <Download aria-hidden="true" className="size-4" /> Download CSV
          </Link>
        ) : null}
        {createLeadHref ? (
          <Link
            href={createLeadHref}
            className="inline-flex h-9 cursor-pointer list-none items-center gap-2 rounded-lg bg-sky-500 px-3 text-xs font-bold text-white hover:bg-sky-600"
          >
            <Plus aria-hidden="true" className="size-4" /> Create Lead
          </Link>
        ) : (
          <details className="lead-modal">
            <summary className="inline-flex h-9 cursor-pointer list-none items-center gap-2 rounded-lg bg-sky-500 px-3 text-xs font-bold text-white hover:bg-sky-600">
              <Plus aria-hidden="true" className="size-4" /> Create Lead
            </summary>
            <div className="lead-modal-backdrop">
              <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-2xl sm:p-6">
                {createLeadForm}
              </div>
            </div>
          </details>
        )}
        {showAdminTools ? (
          <details className="lead-modal">
            <summary className="lead-chip cursor-pointer list-none">
              <Upload aria-hidden="true" className="size-4" /> Import Leads
            </summary>
            <div className="lead-modal-backdrop">
              <div className="w-full max-w-xl rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-2xl sm:p-6">
                {importForm}
              </div>
            </div>
          </details>
        ) : null}
      </div>
    </header>
  );
}

export function SourceTabs({
  currentParams,
  selected,
  total,
  counts,
}: {
  currentParams: SearchParams;
  selected: string;
  total: number;
  counts: Record<string, number>;
}) {
  const { updateParams, pending } = useLeadCentreQuery(currentParams);
  const tabs = [
    { key: "", label: "All", count: total },
    { key: "organic", label: "Organic", count: counts.organic ?? 0 },
    { key: "inorganic", label: "Inorganic", count: counts.inorganic ?? 0 },
  ];

  return (
    <nav aria-label="Filter by lead source category" className="flex flex-wrap gap-2" aria-busy={pending}>
      {tabs.map((tab) => (
        <button
          key={tab.key || "all"}
          type="button"
          aria-pressed={selected === tab.key}
          onClick={() => updateParams({ source_group: tab.key || null })}
          className={`lead-chip ${selected === tab.key ? "lead-chip-active" : ""}`}
        >
          {tab.label} ({tab.count})
        </button>
      ))}
    </nav>
  );
}

export function StageFilterChips({
  currentParams,
  selected,
  counts,
}: {
  currentParams: SearchParams;
  selected: string;
  counts: Record<string, number>;
}) {
  const { updateParams, pending } = useLeadCentreQuery(currentParams);
  const chips = [
    { key: "", label: "All", count: counts.total ?? 0 },
    { key: "active", label: "Active", count: counts.active ?? 0 },
    { key: "new", label: "New Lead", count: counts.new ?? 0 },
    { key: "contacted", label: "Contacted", count: counts.contacted ?? 0 },
    { key: "qualified", label: "Qualified", count: counts.qualified ?? 0 },
    { key: "unqualified", label: "Unqualified", count: counts.unqualified ?? 0 },
    { key: "converted", label: "Converted", count: counts.converted ?? 0 },
  ];
  return (
    <section aria-busy={pending}>
      <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--text-muted)]">Filter by lead status</p>
      <nav aria-label="Filter by lead status" className="flex flex-wrap gap-2">
        {chips.map((chip) => (
          <button
            key={chip.key || "all"}
            type="button"
            aria-pressed={selected === chip.key}
            onClick={() => updateParams({ status: chip.key || null })}
            className={`lead-chip ${selected === chip.key ? "lead-chip-active" : ""}`}
          >
            {chip.label} ({chip.count})
          </button>
        ))}
      </nav>
      <p className="mt-2 text-[11px] text-[var(--text-muted)]">
        Stage filters reflect the statuses currently stored for leads. Additional admissions stages are not present in the current lead schema.
      </p>
    </section>
  );
}

export function SearchFilterBar({
  currentParams,
  search,
  source,
  assignedTo,
  dateFrom,
  dateTo,
  course,
  flaggedOnly,
  sources,
  staff,
}: {
  currentParams: SearchParams;
  search: string;
  source: string;
  assignedTo: string;
  dateFrom: string;
  dateTo: string;
  course: string;
  flaggedOnly: boolean;
  sources: string[];
  staff: StaffAssignee[];
}) {
  const { updateParams, pending } = useLeadCentreQuery(currentParams);
  const [searchValue, setSearchValue] = useState(search);
  const [courseValue, setCourseValue] = useState(course);

  useEffect(() => {
    if (searchValue === search) return;
    const timer = window.setTimeout(() => updateParams({ search: searchValue || null }), 350);
    return () => window.clearTimeout(timer);
  }, [searchValue, search, updateParams]);

  function setAdvancedFilter(key: string, value: string) {
    updateParams({ [key]: value || null });
  }

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center" aria-busy={pending}>
      <label className="min-w-0 flex-1">
        <span className="sr-only">Search name, email, phone or ID</span>
        <input
          type="search"
          value={searchValue}
          onChange={(event) => setSearchValue(event.target.value)}
          placeholder="Search name, email, phone or ID"
          className="lead-input"
        />
      </label>
      <details className="relative">
        <summary className="lead-chip cursor-pointer list-none"><Filter aria-hidden="true" className="size-4" /> Filter</summary>
        <div className="absolute left-0 z-10 mt-2 grid w-[min(90vw,24rem)] gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-xl sm:left-auto sm:right-0">
          <label className="text-xs font-semibold text-[var(--text-primary)]">
            Course
            <input
              value={courseValue}
              onChange={(event) => setCourseValue(event.target.value)}
              onBlur={() => setAdvancedFilter("course", courseValue)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  setAdvancedFilter("course", courseValue);
                }
              }}
              className="lead-input mt-1"
              placeholder="Search course interest"
            />
          </label>
          <label className="text-xs font-semibold text-[var(--text-primary)]">
            Source
            <select value={source} onChange={(event) => setAdvancedFilter("source", event.target.value)} className="lead-input mt-1">
              <option value="">All sources</option>
              {sources.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <label className="text-xs font-semibold text-[var(--text-primary)]">
            Owner
            <select value={assignedTo} onChange={(event) => setAdvancedFilter("assigned_to", event.target.value)} className="lead-input mt-1">
              <option value="">All owners</option>
              <option value="unassigned">Unassigned</option>
              {staff.map((person) => <option key={person.id} value={person.id}>{getAssigneeName(person)}</option>)}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs font-semibold text-[var(--text-primary)]">
              Created from
              <input type="date" value={dateFrom} onChange={(event) => setAdvancedFilter("date_from", event.target.value)} className="lead-input mt-1" />
            </label>
            <label className="text-xs font-semibold text-[var(--text-primary)]">
              Created to
              <input type="date" value={dateTo} onChange={(event) => setAdvancedFilter("date_to", event.target.value)} className="lead-input mt-1" />
            </label>
          </div>
        </div>
      </details>
      <ActionButton
        type="button"
        aria-pressed={flaggedOnly}
        onClick={() => updateParams({ flagged: flaggedOnly ? null : "1" })}
        className={flaggedOnly ? "border-amber-400 bg-amber-50 text-amber-950" : ""}
      >
        <Flag aria-hidden="true" className="size-4" /> Flagged only
      </ActionButton>
      <ActionButton type="button" onClick={() => updateParams({
        source_group: null,
        status: null,
        search: null,
        source: null,
        assigned_to: null,
        date_from: null,
        date_to: null,
        course: null,
        flagged: null,
        page_size: null,
      })}>
        Reset filter
      </ActionButton>
    </div>
  );
}

export function Pagination({
  currentParams,
  count,
  page,
  pageCount,
  pageSize,
}: {
  currentParams: SearchParams;
  count: number;
  page: number;
  pageCount: number;
  pageSize: number;
}) {
  const { updateParams, pending } = useLeadCentreQuery(currentParams);
  const params = new URLSearchParams(currentParams);
  function pageHref(nextPage: number) {
    const next = new URLSearchParams(params);
    if (nextPage > 1) next.set("page", String(nextPage));
    else next.delete("page");
    return `?${next.toString()}`;
  }
  return (
    <div className="flex flex-wrap items-center justify-end gap-2 text-xs" aria-busy={pending}>
      <span className="mr-1 text-[var(--text-muted)]">{count} {count === 1 ? "lead" : "leads"}</span>
      <Link aria-label="Previous page" aria-disabled={page <= 1} href={pageHref(Math.max(1, page - 1))} className="lead-chip aria-disabled:pointer-events-none aria-disabled:opacity-40">‹</Link>
      <span className="whitespace-nowrap font-semibold text-[var(--text-primary)]">Page {page} of {pageCount}</span>
      <Link aria-label="Next page" aria-disabled={page >= pageCount} href={pageHref(Math.min(pageCount, page + 1))} className="lead-chip aria-disabled:pointer-events-none aria-disabled:opacity-40">›</Link>
      <label>
        <span className="sr-only">Leads per page</span>
        <select value={pageSize} onChange={(event) => updateParams({ page_size: event.target.value })} className="lead-input min-w-20 py-1">
          {[10, 25, 50, 100].map((size) => <option key={size} value={size}>{size}</option>)}
        </select>
      </label>
    </div>
  );
}
