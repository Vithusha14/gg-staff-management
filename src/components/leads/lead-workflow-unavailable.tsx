import { AlertTriangle } from "lucide-react";
import { SectionHeading } from "@/components/dashboard/section-heading";

export function LeadWorkflowUnavailable() {
  return (
    <div className="space-y-5">
      <SectionHeading
        eyebrow="Database setup required"
        title="Lead workflow unavailable"
        description="This area stays locked until the connected Supabase project confirms the lead workflow database requirements."
      />
      <div
        role="alert"
        className="flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm leading-6 text-amber-950"
      >
        <AlertTriangle aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
        <p>
          No lead data is displayed or changed. The required migration is a
          local file that must be applied through the approved deployment
          process. If it has already been applied, check the connection and the
          authenticated role permissions for the readiness check.
        </p>
      </div>
    </div>
  );
}
