"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ChevronRight } from "lucide-react";
import type { AppRole } from "@/lib/auth/types";
import { getPositionDefinition, getPositionLabel, type PositionCode } from "@/lib/positions/catalog";
import { getPortalNavGroups, matchPortalNavItem } from "@/lib/positions/portal-nav";

function humanize(segment: string) {
  return decodeURIComponent(segment)
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Position › Section › Page, derived from the unified sidebar. */
export function PortalBreadcrumbs({
  positionCode,
  role,
}: {
  positionCode: PositionCode;
  role: AppRole;
}) {
  const pathname = usePathname();
  const tab = useSearchParams().get("tab");
  const home = getPositionDefinition(positionCode)?.portalPath ?? "/";
  const groups = getPortalNavGroups(positionCode, role);
  const match = matchPortalNavItem(groups, pathname, tab);

  const crumbs: { label: string; href?: string }[] = [
    { label: getPositionLabel(positionCode), href: home },
  ];
  if (match && match.item.href.split("?")[0] !== home) {
    crumbs.push({ label: match.group.label });
    const itemPath = match.item.href.split("?")[0];
    crumbs.push({
      label: match.item.label,
      href: pathname === itemPath ? undefined : match.item.href,
    });
    // Nested detail pages below the matched item (e.g. /staff/leads/123).
    if (pathname.startsWith(`${itemPath}/`)) {
      const rest = pathname.slice(itemPath.length + 1).split("/").filter(Boolean);
      for (const segment of rest.slice(0, 2)) {
        crumbs.push({ label: /^[0-9a-f-]{16,}$/i.test(segment) ? "Details" : humanize(segment) });
      }
    }
  } else if (!match) {
    const parts = pathname.split("/").filter(Boolean).slice(-2);
    for (const part of parts) crumbs.push({ label: humanize(part) });
  } else {
    crumbs.push({ label: "Overview" }, { label: "Dashboard" });
  }

  return (
    <nav aria-label="Breadcrumb" className="mb-4 text-xs text-[var(--text-muted)]">
      <ol className="flex flex-wrap items-center gap-1">
        {crumbs.map((crumb, index) => {
          const last = index === crumbs.length - 1;
          return (
            <li key={`${crumb.label}-${index}`} className="flex items-center gap-1">
              {index > 0 ? <ChevronRight className="size-3" aria-hidden /> : null}
              {crumb.href && !last ? (
                <Link href={crumb.href} className="font-medium hover:text-[var(--text-primary)] hover:underline">
                  {crumb.label}
                </Link>
              ) : (
                <span
                  aria-current={last ? "page" : undefined}
                  className={last ? "font-semibold text-[var(--text-secondary)]" : ""}
                >
                  {crumb.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
