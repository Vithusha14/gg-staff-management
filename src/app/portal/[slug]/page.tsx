import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EmployeeOverview } from "@/components/portal/employee-overview";
import { EmployeeShell } from "@/components/portal/employee-shell";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { POSITION_CATALOG } from "@/lib/positions/catalog";
import { requirePosition } from "@/lib/positions/access";

export const instant = false;

export const metadata: Metadata = { title: "Position Portal | Global Guidance" };

type Props = { params: Promise<{ slug: string }> };

/**
 * Fallback dashboard for any catalogue position whose portalPath is `/portal/<slug>` but has no
 * dedicated folder yet. Adding a position to POSITION_CATALOG therefore routes correctly right away
 * with the full common employee sections (My Work + Employee Services); a bespoke workspace can be
 * added later as `src/app/portal/<slug>/`. Dedicated folders always win over this route.
 */
export default async function GenericPositionPortal({ params }: Props) {
  const { slug } = await params;
  const definition = POSITION_CATALOG.find((p) => p.portalPath === `/portal/${slug}`);
  if (!definition) notFound();

  const profile = await requirePosition([definition.code]);

  return (
    <EmployeeShell profile={profile}>
      <div className="space-y-6">
        <EmployeeOverview profile={profile} />
        <SectionHeading
          eyebrow={definition.department}
          title={definition.name}
          description={definition.description}
        />
      </div>
    </EmployeeShell>
  );
}
