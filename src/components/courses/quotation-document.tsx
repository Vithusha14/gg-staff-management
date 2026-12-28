"use client";

import { HistoryBackButton } from "@/components/navigation/history-back";
import type { SavedQuotation } from "@/lib/courses/types";

// Older saved quotations stored an em dash for empty values.
function cell(value: string | null | undefined) {
  return !value || value === "\u2014" ? "-" : value;
}

export function QuotationDocument({
  quotation,
  preparedByName,
  backHref = "/staff/course-finder",
}: {
  quotation: SavedQuotation;
  preparedByName: string;
  backHref?: string;
}) {
  const when = new Date(quotation.created_at).toLocaleDateString("en-GB", {
    timeZone: "Asia/Colombo",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <div className="mx-auto max-w-5xl bg-white p-6 text-slate-900 sm:p-10 print:p-0">
      <div className="mb-6 flex flex-wrap items-center gap-2 print:hidden">
        <HistoryBackButton
          fallbackHref={backHref}
          className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          ← Back to Course Finder
        </HistoryBackButton>
        <button
          type="button"
          onClick={() => window.print()}
          className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-bold text-white hover:bg-sky-500"
        >
          Print / Save as PDF
        </button>
      </div>

      <header className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Global Guidance Education Consultancy
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Programme quotation · {when} · Prepared by {preparedByName}
          {quotation.student_name ? ` · For ${quotation.student_name}` : ""}
        </p>
        {quotation.message ? (
          <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
            {quotation.message}
          </p>
        ) : null}
      </header>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] border-collapse text-left text-sm">
          <thead>
            <tr className="bg-slate-100 text-[11px] font-bold uppercase tracking-wide text-slate-600">
              <th className="px-3 py-2.5">University</th>
              <th className="px-3 py-2.5">Programme</th>
              <th className="px-3 py-2.5">Tuition</th>
              <th className="px-3 py-2.5">Intakes</th>
              <th className="px-3 py-2.5">IELTS</th>
              <th className="px-3 py-2.5">Entry requirements</th>
            </tr>
          </thead>
          <tbody>
            {quotation.items.map((item) => (
              <tr key={item.programme_id} className="border-b border-slate-200 align-top">
                <td className="px-3 py-3">
                  <p className="font-semibold text-slate-900">{item.university}</p>
                  <p className="text-xs text-slate-500">
                    {[item.city, item.country].filter(Boolean).join(", ")}
                  </p>
                </td>
                <td className="px-3 py-3">
                  <p className="font-semibold text-slate-900">{item.program}</p>
                  <p className="text-xs text-slate-500">
                    {item.study_level}
                    {item.duration ? ` · ${item.duration}` : ""}
                  </p>
                </td>
                <td className="px-3 py-3 whitespace-nowrap">{cell(item.tuition_label)}</td>
                <td className="px-3 py-3 whitespace-nowrap">{cell(item.intake)}</td>
                <td className="px-3 py-3 whitespace-nowrap">{cell(item.ielts)}</td>
                <td className="px-3 py-3">{cell(item.entry_requirements)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-8 border-t border-slate-200 pt-4 text-xs leading-relaxed text-slate-500">
        Fees, intakes and entry requirements are indicative and can change without notice - they are
        confirmed by the university in your offer. Where an entry year is shown, the fee is the
        international-student fee the university published for that year. Living costs, visa and
        travel are not included.
      </p>
    </div>
  );
}
