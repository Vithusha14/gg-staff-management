import type { Metadata } from "next";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";

export const metadata: Metadata = { title: "Interview Prep | Global Guidance" };

const CHECKLIST = [
  "Confirm interview date, time and platform",
  "Review student academic background and course choice",
  "Prepare common university interview questions",
  "Check document readiness (passport, transcripts, English test)",
  "Practice introduction and motivation answers",
  "Confirm dress code / camera / quiet space for online interviews",
  "Log outcome and next steps in Lead Centre after the interview",
];

export default async function Page() {
  await requirePosition(["student_counsellor", "jr_counsellor_tiktok"]);
  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Counsellor"
        title="Interview Preparation"
        description="Operational checklist for student interview readiness. Pair with Lead Centre notes."
      />
      <ol className="list-decimal space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-6 pl-10 text-sm leading-6">
        {CHECKLIST.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ol>
    </div>
  );
}
