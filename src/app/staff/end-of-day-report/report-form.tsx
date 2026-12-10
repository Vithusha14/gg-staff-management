"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition, type ReactNode } from "react";
import { Download, Eye, FileText, MessageCircle } from "lucide-react";
import { submitEveningReportAction } from "@/app/staff/dashboard/daily-actions";
import { DECLARATIONS } from "@/app/staff/dashboard/daily-config";

type LeadSummary = {
  totalHandled: number;
  contacted: number;
  completed: number;
  pending: number;
  followupsCompleted: number;
  followupsRemaining: number;
};

type Props = {
  staffName: string;
  staffId: string;
  workDate: string;
  checkInAt: string;
  location: string;
  mood: string;
  alreadySubmitted: boolean;
  reportId: string | null;
  pdfPath: string | null;
  eodStatus: string;
  stats: {
    total: number;
    completed: number;
    pending: number;
    inProgress: number;
    blocked: number;
    completion: number;
  };
  completedTitles: string[];
  openTitles: string[];
  leadSummary: LeadSummary;
  followupNotes: string[];
  whatsappContacts?: Array<{
    id: string;
    role: "hr_manager" | "admin";
    name: string;
    phone: string;
    label: string;
  }>;
  initial: {
    summary: string;
    incomplete: string;
    incompleteReason: string;
    achievements: string;
    escalations: string;
    tomorrow: string;
    declaration: string;
    leadsContacted: number;
    registrations: number;
    offers: number;
    completion: number;
  };
};

/** Exact WhatsApp report body (newlines preserved; encode at send time). */
function buildWhatsAppReportText(opts: {
  staffName: string;
  workDate: string;
  checkInAt: string;
  location: string;
  stats: Props["stats"];
  leadSummary: LeadSummary;
  tomorrow: string;
}) {
  return [
    `*Global Guidance — Daily Work Report*`,
    `Staff: ${opts.staffName}`,
    `Date: ${opts.workDate}`,
    `Check-in: ${opts.checkInAt} (${opts.location})`,
    ``,
    `*Tasks*`,
    `Total: ${opts.stats.total} | Done: ${opts.stats.completed} | Pending: ${opts.stats.pending} | In progress: ${opts.stats.inProgress} | Blocked: ${opts.stats.blocked}`,
    `Completion: ${opts.stats.completion}%`,
    ``,
    `*Leads*`,
    `Handled: ${opts.leadSummary.totalHandled} | Contacted: ${opts.leadSummary.contacted} | Closed: ${opts.leadSummary.completed}`,
    `Follow-ups done: ${opts.leadSummary.followupsCompleted} | Remaining: ${opts.leadSummary.followupsRemaining}`,
    ``,
    `*Tomorrow*`,
    opts.tomorrow.trim() || "—",
    ``,
    `Submitted from Staff Portal.`,
  ].join("\n");
}

function isMobileDevice() {
  if (typeof navigator === "undefined") return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

/**
 * Free WhatsApp open (no paid API):
 * - Mobile: same-tab https://wa.me/<phone>?text=...
 * - Desktop: launch whatsapp:// Desktop app (same page stays).
 *   Do NOT auto-redirect to wa.me — that always lands on api.whatsapp.com
 *   ("Open app / Continue to WhatsApp Web"). If the app did not take focus,
 *   return the web URL so the UI can offer a manual same-tab fallback.
 * Never uses target="_blank" / window.open().
 */
function openWhatsAppChat(
  phone: string,
  message: string,
  onNeedWebFallback?: (webUrl: string) => void,
) {
  const encoded = encodeURIComponent(message);
  const webUrl = `https://wa.me/${phone}?text=${encoded}`;
  const appUrl = `whatsapp://send?phone=${phone}&text=${encoded}`;

  // Mobile: go straight to wa.me in the same tab.
  if (isMobileDevice()) {
    window.location.href = webUrl;
    return;
  }

  // Desktop: trigger WhatsApp Desktop protocol without leaving this page.
  // (window.location → whatsapp:// + auto wa.me fallback was wrong on Windows:
  //  the tab stays "visible" even when the app opens, so we always hit api.whatsapp.com.)
  let handedOff = false;
  const markHandedOff = () => {
    handedOff = true;
  };
  window.addEventListener("blur", markHandedOff, { once: true });
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.visibilityState === "hidden") markHandedOff();
    },
    { once: true },
  );

  const anchor = document.createElement("a");
  anchor.href = appUrl;
  anchor.rel = "noopener";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();

  // Chrome may show "Open WhatsApp?" — give time. Only then offer web fallback in UI.
  window.setTimeout(() => {
    if (!handedOff && document.visibilityState === "visible") {
      onNeedWebFallback?.(webUrl);
    }
  }, 2500);
}

const card =
  "rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/60";
const input =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";
const label = "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400";
const primaryBtn =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-60";
const ghostBtn =
  "inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800";

function PreviewBlock({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="border-b border-slate-200 pb-3 last:border-0 last:pb-0 dark:border-slate-700">
      <h3 className="text-xs font-bold uppercase tracking-wide text-sky-700 dark:text-sky-300">{title}</h3>
      <div className="mt-2 text-sm text-slate-700 dark:text-slate-200">{children}</div>
    </div>
  );
}

export function EndOfDayReportForm({
  staffName,
  staffId,
  workDate,
  checkInAt,
  location,
  mood,
  alreadySubmitted,
  reportId,
  pdfPath,
  eodStatus,
  stats,
  completedTitles,
  openTitles,
  leadSummary,
  followupNotes,
  whatsappContacts = [],
  initial,
}: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [submittedLocally, setSubmittedLocally] = useState(false);
  const [selectedContactId, setSelectedContactId] = useState(whatsappContacts[0]?.id ?? "");
  const [whatsappWebFallbackUrl, setWhatsappWebFallbackUrl] = useState<string | null>(null);

  const [summary, setSummary] = useState(initial.summary);
  const [incomplete, setIncomplete] = useState(initial.incomplete);
  const [incompleteReason, setIncompleteReason] = useState(initial.incompleteReason);
  const [achievements, setAchievements] = useState(initial.achievements);
  const [escalations, setEscalations] = useState(initial.escalations);
  const [tomorrow, setTomorrow] = useState(initial.tomorrow);
  const [declaration, setDeclaration] = useState(initial.declaration);
  const [leadsContacted, setLeadsContacted] = useState(String(initial.leadsContacted));
  const [registrations, setRegistrations] = useState(String(initial.registrations));
  const [offers, setOffers] = useState(String(initial.offers));
  const locked = (alreadySubmitted || submittedLocally) && eodStatus !== "revision_requested";
  const showWhatsApp = alreadySubmitted || submittedLocally || ["submitted", "under_review", "reviewed"].includes(eodStatus);

  const selectedContact =
    whatsappContacts.find((c) => c.id === selectedContactId) ?? whatsappContacts[0] ?? null;

  const comparisonCards = useMemo(
    () => [
      { label: "Total tasks", value: stats.total },
      { label: "Completed", value: stats.completed },
      { label: "Pending", value: stats.pending },
      { label: "In progress", value: stats.inProgress },
      { label: "Blocked", value: stats.blocked },
      { label: "Completion", value: `${stats.completion}%` },
    ],
    [stats],
  );

  function submit() {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const res = await submitEveningReportAction({
        summary,
        incomplete,
        incompleteReason,
        achievements,
        completion: stats.completion,
        leadsContacted: Number(leadsContacted) || 0,
        registrations: Number(registrations) || 0,
        offers: Number(offers) || 0,
        escalations,
        tomorrow,
        declaration,
        generatePdf: true,
      });
      if (res.ok) {
        setNotice(res.message);
        setSubmittedLocally(true);
        router.refresh();
      } else setError(res.message);
    });
  }

  const declarationLabel = DECLARATIONS.find((d) => d.value === declaration)?.label ?? declaration;

  return (
    <div className="space-y-3">
      {locked ? (
        <p
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200"
        >
          Report status: <strong className="capitalize">{eodStatus.replaceAll("_", " ")}</strong>. Check out from
          the Dashboard when you leave.
        </p>
      ) : (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
          File this report before you leave. Task/lead totals are calculated automatically. Submitting does not check
          you out.
        </p>
      )}

      {notice ? (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
          {error}
        </p>
      ) : null}

      <section className={card}>
        <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">A. Employee information</h2>
        <p className="mt-1 text-xs text-slate-500">Automatically filled from attendance (read-only).</p>
        <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-3">
          {[
            ["Staff name", staffName],
            ["Staff ID", staffId.slice(0, 8) + "…"],
            ["Working date", workDate],
            ["Check-in", checkInAt],
            ["Location", location],
            ["Mood", mood],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className={label}>{k}</dt>
              <dd className="font-medium text-slate-900 dark:text-slate-100">{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className={card}>
        <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Task comparison</h2>
        <p className="mt-1 text-xs text-slate-500">Calculated from today&apos;s saved task records.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {comparisonCards.map((c) => (
            <div key={c.label} className="rounded-xl border border-slate-200 px-3 py-3 dark:border-slate-700">
              <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">{c.value}</p>
              <p className="text-xs font-medium text-slate-500">{c.label}</p>
            </div>
          ))}
        </div>
        <div
          className="mt-4 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
          role="progressbar"
          aria-valuenow={stats.completion}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className="h-full rounded-full bg-emerald-500" style={{ width: `${stats.completion}%` }} />
        </div>
      </section>

      <section className={card}>
        <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">B. Daily work summary</h2>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div>
            <label className={label}>Main work completed (editable)</label>
            <textarea
              className={input}
              rows={6}
              disabled={locked}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Tick tasks in your checklist, or list what you completed here."
            />
          </div>
          <div>
            <label className={label}>Tasks not completed (editable)</label>
            <textarea
              className={input}
              rows={6}
              disabled={locked}
              value={incomplete}
              onChange={(e) => setIncomplete(e.target.value)}
            />
          </div>
        </div>
        <div className="mt-4">
          <label className={label}>Reason for incomplete tasks</label>
          <textarea
            className={input}
            rows={3}
            disabled={locked}
            value={incompleteReason}
            onChange={(e) => setIncompleteReason(e.target.value)}
            placeholder="waiting on the student, system issue, management dependency"
          />
        </div>
        <div className="mt-4">
          <label className={label}>Important achievements</label>
          <textarea
            className={input}
            rows={3}
            disabled={locked}
            value={achievements}
            onChange={(e) => setAchievements(e.target.value)}
          />
        </div>
      </section>

      <section className={card}>
        <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">C. Lead management summary</h2>
        <p className="mt-1 text-xs text-slate-500">
          Retrieved from Lead Centre / follow-ups. Totals below are calculated; only contact counts can be adjusted.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {[
            ["Leads handled", leadSummary.totalHandled],
            ["Completed / closed", leadSummary.completed],
            ["Still pending", leadSummary.pending],
            ["Follow-ups completed today", leadSummary.followupsCompleted],
            ["Follow-ups remaining", leadSummary.followupsRemaining],
          ].map(([k, v]) => (
            <div key={String(k)} className="rounded-xl border border-slate-200 px-3 py-3 dark:border-slate-700">
              <p className="text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">{v}</p>
              <p className="text-xs text-slate-500">{k}</p>
            </div>
          ))}
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div>
            <label className={label}>Leads contacted (adjustable)</label>
            <input
              className={input}
              type="number"
              min={0}
              disabled={locked}
              value={leadsContacted}
              onChange={(e) => setLeadsContacted(e.target.value)}
            />
          </div>
          <div>
            <label className={label}>Registrations</label>
            <input
              className={input}
              type="number"
              min={0}
              disabled={locked}
              value={registrations}
              onChange={(e) => setRegistrations(e.target.value)}
            />
          </div>
          <div>
            <label className={label}>Offers / CAS / CoE</label>
            <input
              className={input}
              type="number"
              min={0}
              disabled={locked}
              value={offers}
              onChange={(e) => setOffers(e.target.value)}
            />
          </div>
        </div>
        {followupNotes.length ? (
          <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-slate-600 dark:text-slate-300">
            {followupNotes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        ) : null}
      </section>

      <section className={card}>
        <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">D. Challenges and next day</h2>
        <div className="mt-4 space-y-4">
          <div>
            <label className={label}>Challenges / escalations</label>
            <textarea
              className={input}
              rows={3}
              disabled={locked}
              value={escalations}
              onChange={(e) => setEscalations(e.target.value)}
              placeholder="Student issues handled, urgent matters raised"
            />
          </div>
          <div>
            <label className={label}>Tomorrow&apos;s top priorities</label>
            <textarea
              className={input}
              rows={3}
              disabled={locked}
              value={tomorrow}
              onChange={(e) => setTomorrow(e.target.value)}
              placeholder={"1.\n2.\n3."}
            />
          </div>
          <div>
            <span className={label}>Self-declaration (required)</span>
            <div className="flex flex-wrap gap-2">
              {DECLARATIONS.map((d) => (
                <button
                  key={d.value}
                  type="button"
                  disabled={locked}
                  onClick={() => setDeclaration(d.value)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
                    declaration === d.value
                      ? "border-sky-500 bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300"
                      : "border-slate-300 text-slate-700 dark:border-slate-700 dark:text-slate-300"
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {preview ? (
        <section className={`${card} max-w-3xl`}>
          <div className="mb-3 flex items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-slate-700">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Global Guidance</p>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Daily Work Report Preview</h2>
            </div>
            <span className="rounded-full border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:border-slate-600 dark:text-slate-300">
              Document view
            </span>
          </div>

          <div className="space-y-3">
            <PreviewBlock title="Employee">
              <div className="grid gap-2 sm:grid-cols-3">
                <p>
                  <span className="text-slate-500">Name:</span> {staffName}
                </p>
                <p>
                  <span className="text-slate-500">Date:</span> {workDate}
                </p>
                <p>
                  <span className="text-slate-500">Check-in:</span> {checkInAt}
                </p>
                <p>
                  <span className="text-slate-500">Location:</span> {location}
                </p>
                <p>
                  <span className="text-slate-500">Mood:</span> {mood}
                </p>
                <p>
                  <span className="text-slate-500">Staff ID:</span> {staffId.slice(0, 8)}…
                </p>
              </div>
            </PreviewBlock>

            <PreviewBlock title="Task summary">
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {comparisonCards.map((c) => (
                  <div key={c.label} className="rounded-lg bg-slate-50 px-2 py-1.5 text-center dark:bg-slate-950">
                    <p className="text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">{c.value}</p>
                    <p className="text-[10px] text-slate-500">{c.label}</p>
                  </div>
                ))}
              </div>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                <div>
                  <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">Completed</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs">
                    {(completedTitles.length ? completedTitles : ["None"]).map((t) => (
                      <li key={t}>{t}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">Still open</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs">
                    {(openTitles.length ? openTitles : ["None"]).map((t) => (
                      <li key={t}>{t}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </PreviewBlock>

            <PreviewBlock title="Lead activity">
              <div className="grid gap-2 sm:grid-cols-3">
                <p>Handled: {leadSummary.totalHandled}</p>
                <p>Contacted: {leadsContacted || leadSummary.contacted}</p>
                <p>Closed: {leadSummary.completed}</p>
                <p>Pending: {leadSummary.pending}</p>
                <p>Follow-ups done: {leadSummary.followupsCompleted}</p>
                <p>Follow-ups left: {leadSummary.followupsRemaining}</p>
              </div>
            </PreviewBlock>

            <PreviewBlock title="Work notes">
              <p className="whitespace-pre-wrap text-xs">
                <strong>Completed work:</strong>
                {"\n"}
                {summary || "—"}
              </p>
              <p className="mt-2 whitespace-pre-wrap text-xs">
                <strong>Incomplete:</strong>
                {"\n"}
                {incomplete || "—"}
              </p>
              <p className="mt-2 whitespace-pre-wrap text-xs">
                <strong>Reason:</strong> {incompleteReason || "—"}
              </p>
              <p className="mt-2 whitespace-pre-wrap text-xs">
                <strong>Achievements:</strong> {achievements || "—"}
              </p>
              <p className="mt-2 whitespace-pre-wrap text-xs">
                <strong>Challenges:</strong> {escalations || "—"}
              </p>
              <p className="mt-2 whitespace-pre-wrap text-xs">
                <strong>Tomorrow:</strong>
                {"\n"}
                {tomorrow || "—"}
              </p>
              <p className="mt-2 text-xs">
                <strong>Declaration:</strong> {declarationLabel || "—"}
              </p>
            </PreviewBlock>
          </div>
        </section>
      ) : null}

      {showWhatsApp ? (
        <section className={`${card} border-emerald-200 dark:border-emerald-500/30`}>
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">WhatsApp chat — HR / Admin</h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Report is already saved. Choose HR or Admin — opens in this tab (Desktop app if installed, otherwise
            WhatsApp Web).
          </p>

          {whatsappContacts.length === 0 ? (
            <p
              role="alert"
              className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100"
            >
              No HR/Admin WhatsApp number found. Add a phone on the HR/Admin profile, or set{" "}
              <code className="font-mono">NEXT_PUBLIC_HR_WHATSAPP</code> /{" "}
              <code className="font-mono">NEXT_PUBLIC_ADMIN_WHATSAPP</code> (example:{" "}
              <code className="font-mono">94771234567</code>).
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              <label className={label}>Send chat to</label>
              <div className="flex flex-wrap gap-2">
                {whatsappContacts.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedContactId(c.id)}
                    className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
                      selectedContact?.id === c.id
                        ? "border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200"
                        : "border-slate-300 text-slate-700 dark:border-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {c.role === "admin" ? "Admin" : "HR"} · {c.name}
                  </button>
                ))}
              </div>
              {selectedContact ? (
                <p className="text-[11px] text-slate-500">
                  Direct chat → +{selectedContact.phone} ({selectedContact.label})
                </p>
              ) : null}
              <button
                type="button"
                disabled={!selectedContact?.phone}
                onClick={() => {
                  if (!selectedContact?.phone) return;
                  // DB save already happened on Submit Report before this button appears.
                  setWhatsappWebFallbackUrl(null);
                  const message = buildWhatsAppReportText({
                    staffName,
                    workDate,
                    checkInAt,
                    location,
                    stats,
                    leadSummary: {
                      ...leadSummary,
                      contacted: Number(leadsContacted) || leadSummary.contacted,
                    },
                    tomorrow,
                  });
                  openWhatsAppChat(selectedContact.phone, message, (webUrl) => {
                    setWhatsappWebFallbackUrl(webUrl);
                  });
                }}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <MessageCircle className="h-4 w-4" aria-hidden />
                Open WhatsApp Desktop with {selectedContact?.role === "admin" ? "Admin" : "HR"}
              </button>
              {whatsappWebFallbackUrl ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
                  <p>
                    WhatsApp Desktop did not open? If Chrome asked &quot;Open WhatsApp?&quot;, click{" "}
                    <strong>Open</strong>. If the app is not installed, use the button below (same tab).
                  </p>
                  <button
                    type="button"
                    className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    onClick={() => {
                      // Same-tab only — no target=_blank / window.open
                      window.location.href = whatsappWebFallbackUrl;
                    }}
                  >
                    Open WhatsApp Web (same tab)
                  </button>
                </div>
              ) : (
                <p className="text-[11px] text-slate-500">
                  This opens the WhatsApp Desktop app. If the browser asks for permission, choose Allow / Open.
                </p>
              )}
            </div>
          )}
        </section>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={ghostBtn} onClick={() => setPreview((v) => !v)}>
          <Eye className="h-3.5 w-3.5" aria-hidden />
          {preview ? "Hide preview" : "Preview report"}
        </button>
        {reportId && (pdfPath || alreadySubmitted || submittedLocally) ? (
          <a className={ghostBtn} href={`/api/reports/daily/${reportId}/pdf`} target="_blank" rel="noreferrer">
            <Download className="h-3.5 w-3.5" aria-hidden />
            Download PDF
          </a>
        ) : null}
        {!locked ? (
          <button type="button" className={primaryBtn} disabled={pending} onClick={submit}>
            <FileText className="h-4 w-4" aria-hidden />
            Submit Report
          </button>
        ) : null}
        <Link href="/staff/dashboard" className={ghostBtn}>
          Back to Dashboard
        </Link>
      </div>
    </div>
  );
}
