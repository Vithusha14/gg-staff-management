import type { Metadata } from "next";
import Link from "next/link";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";

export const instant = false;

export const metadata: Metadata = { title: "Marketing Oversight | Global Guidance" };

export default async function CooMarketingPage() {
  await requirePosition(["coo"]);
  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="COO Portal"
        title="Marketing Oversight"
        description="High-level marketing performance view. Detailed content calendar and campaigns ship with the Marketing portal in Phase 3."
      />
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-6 text-sm leading-6 text-[var(--text-secondary)]">
        <p>
          Use Communication Centre channels (including marketing) for team coordination today.
          Campaign spend vs leads analytics will appear here once the marketing content tables are
          live.
        </p>
        <Link
          href="/hr/communications"
          className="mt-4 inline-flex font-semibold text-sky-700 hover:underline dark:text-sky-300"
        >
          Open Communication Centre
        </Link>
      </section>
    </div>
  );
}
