"use client";

import Link from "next/link";
import {
  useActionState,
  useEffect,
  useMemo,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Activity,
  Bell,
  BookOpen,
  CalendarDays,
  FileText,
  Flag,
  MessageSquare,
  NotebookPen,
  Phone,
  PhoneCall,
  RefreshCw,
  ScrollText,
  Trash2,
  UserPlus,
  UserRound,
  Users,
  Wallet,
  X,
  AlertTriangle,
} from "lucide-react";
import {
  addLeadFollowupAction,
  assignLeadToStaffAction,
  requestLeadRemovalAction,
  unassignLeadAction,
  updateAssignedLeadStatusAction,
} from "@/app/staff-actions";
import { flagLeadAction, saveStaffLeadAction } from "@/app/staff/leads/lead-profile-actions";
import { inviteStudentPortalAction } from "@/app/student-actions";
import { AssignLeadDialog } from "@/components/leads/assign-lead-dialog";
import { LeadAttachmentPanel } from "@/components/leads/lead-attachment-panel";
import {
  LeadInterestUpdatesPanel,
  LeadStudentInterestsPanel,
} from "@/components/leads/lead-student-interests";
import {
  HistoryAwareLink,
  markAppNavigation,
} from "@/components/navigation/history-back";
import {
  getLeadStatusLabel,
  LEAD_STATUSES,
  type Lead,
  type LeadActionState,
  type LeadActivity,
  type LeadFollowup,
  type StaffAssignee,
} from "@/lib/leads/types";
import { PIPELINE_STAGES } from "@/lib/leads/pipeline-stages";

function StaffStatusSelect({
  leadId,
  status,
  onStatusChange,
}: {
  leadId: string;
  status: Lead["status"];
  onStatusChange: (next: Lead["status"]) => void;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [value, setValue] = useState(status);

  useEffect(() => {
    setValue(status);
  }, [status, leadId]);

  function handleChange(next: Lead["status"]) {
    const previous = value;
    setValue(next);
    onStatusChange(next);
    setError(null);
    start(async () => {
      const form = new FormData();
      form.set("id", leadId);
      form.set("status", next);
      const res = await updateAssignedLeadStatusAction({}, form);
      if (res.status === "error") {
        setValue(previous);
        onStatusChange(previous);
        setError(res.message ?? "Status could not be updated.");
      }
    });
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <label
        htmlFor={`centre-status-${leadId}`}
        className="text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]"
      >
        Status
      </label>
      <select
        id={`centre-status-${leadId}`}
        value={value}
        disabled={pending}
        onChange={(event) => handleChange(event.target.value as Lead["status"])}
        className="h-9 min-w-[8.5rem] rounded-xl border border-sky-500/40 bg-[var(--bg-elevated)] px-3 text-xs font-bold text-[var(--text-primary)] outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/30 disabled:opacity-60"
      >
        {LEAD_STATUSES.map((item) => (
          <option key={item} value={item}>
            {getLeadStatusLabel(item)}
          </option>
        ))}
      </select>
      {pending ? (
        <span className="text-[10px] font-medium text-sky-600 dark:text-sky-300">Saving…</span>
      ) : null}
      {error ? (
        <span role="alert" className="max-w-[12rem] text-[10px] font-medium text-rose-600">
          {error}
        </span>
      ) : null}
    </div>
  );
}

export type CentreLead = Lead & {
  destination?: string | null;
  intake?: string | null;
  university?: string | null;
  pipeline_stage?: string | null;
  lead_category?: string | null;
  is_flagged?: boolean | null;
  flag_reason?: string | null;
  student_user_id?: string | null;
  student_interest_type?: string | null;
  student_interest_submitted_at?: string | null;
};

type TabId =
  | "profile"
  | "timeline"
  | "staff"
  | "reminder"
  | "notes"
  | "courses"
  | "counselling"
  | "payments"
  | "documents"
  | "messages"
  | "ai_calls"
  | "phone_calls"
  | "activity"
  | "interactions"
  | "reenquiries"
  | "other"
  | "applications";

export type CentreEmailMessage = {
  id: string;
  direction: string;
  status: string;
  sender: string;
  recipient: string;
  subject: string;
  body_text: string | null;
  snippet: string | null;
  sent_at: string | null;
  received_at: string | null;
  created_at: string;
  gmail_thread_id: string | null;
};

const TABS: { id: TabId; label: string; icon: typeof UserRound }[] = [
  { id: "profile", label: "Profile Details", icon: UserRound },
  { id: "timeline", label: "Timeline", icon: ScrollText },
  { id: "staff", label: "Assigned Staff", icon: Users },
  { id: "reminder", label: "Reminder", icon: Bell },
  { id: "notes", label: "Notes", icon: NotebookPen },
  { id: "courses", label: "Interests & Courses", icon: BookOpen },
  { id: "counselling", label: "Counselling", icon: MessageSquare },
  { id: "payments", label: "Payments", icon: Wallet },
  { id: "documents", label: "Documents", icon: FileText },
  { id: "messages", label: "Messages", icon: MessageSquare },
  { id: "ai_calls", label: "AI Call Records", icon: Phone },
  { id: "phone_calls", label: "Phone Call Records", icon: PhoneCall },
  { id: "activity", label: "Activity Logs", icon: Activity },
  { id: "interactions", label: "Interaction Logs", icon: RefreshCw },
  { id: "reenquiries", label: "Re-Enquiries", icon: RefreshCw },
  { id: "other", label: "Other Services", icon: Flag },
  { id: "applications", label: "Applications", icon: FileText },
];

function fmt(iso: string | null | undefined) {
  if (!iso) return "-";
  try {
    return new Date(iso).toLocaleString("en-LK", {
      timeZone: "Asia/Colombo",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "-";
  }
}

function Field({
  label,
  value,
  emphasize,
}: {
  label: string;
  value: ReactNode;
  emphasize?: boolean;
}) {
  return (
    <div className="min-w-0 border-b border-[var(--border)] py-2.5">
      <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--text-muted)]">{label}</p>
      <div
        className={`mt-1 break-words ${
          emphasize
            ? "text-base font-semibold text-[var(--text-primary)]"
            : "text-sm text-[var(--text-primary)]"
        }`}
      >
        {value || "-"}
      </div>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="py-6 text-center text-sm text-[var(--text-muted)]">{text}</p>;
}

function IconBtn({
  label,
  onClick,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={`inline-flex size-8 items-center justify-center rounded-lg border border-[var(--border)] transition ${
        danger
          ? "text-rose-600 hover:bg-rose-50 hover:text-rose-700"
          : "text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
      }`}
    >
      {children}
    </button>
  );
}

function LogForm({
  leadId,
  type,
  buttonLabel,
  placeholder,
  showCallFields,
  requireDue,
  tag,
  onSaved,
}: {
  leadId: string;
  type: string;
  buttonLabel: string;
  placeholder: string;
  showCallFields?: boolean;
  requireDue?: boolean;
  tag?: string;
  onSaved?: (row: LeadFollowup) => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [notes, setNotes] = useState("");
  const [outcome, setOutcome] = useState("");
  const [direction, setDirection] = useState("Outgoing");
  const [duration, setDuration] = useState("");
  const [dueAt, setDueAt] = useState(() => {
    if (!requireDue) return "";
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Colombo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(new Date());
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
    return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
  });
  const [msg, setMsg] = useState<string | null>(null);
  const [ok, setOk] = useState(false);

  return (
    <form
      className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-3"
      onSubmit={(e) => {
        e.preventDefault();
        setOk(false);
        if (!notes.trim()) {
          setMsg("Enter notes / summary before saving.");
          return;
        }
        if (requireDue && !dueAt) {
          setMsg("Pick a due date/time so this reminder is saved correctly.");
          return;
        }
        const fd = new FormData();
        fd.set("lead_id", leadId);
        fd.set("interaction_type", type);
        const body = notes.trim();
        const tagged = tag ? `[${tag}] ${body}` : body;
        const summary = showCallFields
          ? `[${direction}${duration ? ` · ${duration}s` : ""}] ${tagged}`
          : tagged;
        fd.set("notes", summary);
        fd.set("outcome", outcome.trim());
        fd.set("next_followup_at", dueAt || "");
        start(async () => {
          const res = await addLeadFollowupAction({}, fd);
          if (res.status === "success") {
            setNotes("");
            setOutcome("");
            setDuration("");
            setDueAt("");
            setOk(true);
            setMsg(res.message ?? "Saved successfully.");
            if (res.followup) onSaved?.(res.followup);
            router.refresh();
          } else {
            const detail = res.fieldErrors
              ? Object.values(res.fieldErrors).filter(Boolean).join(" · ")
              : null;
            setMsg(detail || res.message || "Could not save. Try again.");
          }
        });
      }}
    >
      {showCallFields ? (
        <div className="grid gap-2 sm:grid-cols-3">
          <label className="block">
            <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
              Direction
            </span>
            <select
              className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)]"
              value={direction}
              onChange={(e) => setDirection(e.target.value)}
            >
              <option>Outgoing</option>
              <option>Incoming</option>
            </select>
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
              Outcome
            </span>
            <input
              className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] outline-none focus:border-sky-500"
              value={outcome}
              onChange={(e) => setOutcome(e.target.value)}
              placeholder="Answered, no answer, voicemail…"
            />
          </label>
          <label className="block sm:col-span-3">
            <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
              Duration (seconds)
            </span>
            <input
              type="number"
              min={0}
              className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] outline-none focus:border-sky-500"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
            />
          </label>
        </div>
      ) : null}
      <label className="block">
        <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
          {showCallFields ? "Summary" : requireDue ? "What to remember" : "Notes"}
        </span>
        <textarea
          className="min-h-20 w-full rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-sky-500"
          placeholder={placeholder}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          required
        />
      </label>
      {requireDue ? (
        <label className="block">
          <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
            Due (required)
          </span>
          <input
            type="datetime-local"
            required
            className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] outline-none focus:border-sky-500"
            value={dueAt}
            onFocus={() => {
              if (dueAt) return;
              const parts = new Intl.DateTimeFormat("en-CA", {
                timeZone: "Asia/Colombo",
                year: "numeric",
                month: "2-digit",
                day: "2-digit",
                hour: "2-digit",
                minute: "2-digit",
                hour12: false,
              }).formatToParts(new Date());
              const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
              setDueAt(`${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`);
            }}
            onChange={(e) => setDueAt(e.target.value)}
          />
        </label>
      ) : null}
      {!showCallFields && !requireDue ? (
        <label className="block">
          <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
            Outcome (optional)
          </span>
          <input
            className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] outline-none focus:border-sky-500"
            value={outcome}
            onChange={(e) => setOutcome(e.target.value)}
          />
        </label>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="inline-flex h-10 items-center justify-center rounded-lg bg-sky-500 px-4 text-sm font-semibold text-white hover:bg-sky-600 disabled:opacity-60"
      >
        {pending ? "Saving…" : buttonLabel}
      </button>
      {msg ? (
        <p
          role={ok ? "status" : "alert"}
          className={`text-xs ${ok ? "text-emerald-700" : "text-rose-700"}`}
        >
          {msg}
        </p>
      ) : null}
    </form>
  );
}

function taggedEntries(rows: LeadFollowup[], tag: string) {
  const prefix = `[${tag}]`;
  return rows.filter((r) => r.notes.startsWith(prefix) || r.notes.includes(`${prefix} `));
}

function ProfileSaveForm({
  lead,
  onSaved,
}: {
  lead: CentreLead;
  onSaved: (patch: Partial<CentreLead>) => void;
}) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [phone, setPhone] = useState(lead.student_phone ?? "");
  const [email, setEmail] = useState(lead.student_email ?? "");
  const [destination, setDestination] = useState(lead.destination ?? "");
  const [course, setCourse] = useState(lead.course_interest ?? "");
  const [intake, setIntake] = useState(lead.intake ?? "");
  const [source, setSource] = useState(lead.source ?? "");
  const [notes, setNotes] = useState(lead.notes ?? "");
  const [pipelineStage, setPipelineStage] = useState(
    lead.pipeline_stage || "new_enquiry",
  );

  useEffect(() => {
    setPhone(lead.student_phone ?? "");
    setEmail(lead.student_email ?? "");
    setDestination(lead.destination ?? "");
    setCourse(lead.course_interest ?? "");
    setIntake(lead.intake ?? "");
    setSource(lead.source ?? "");
    setNotes(lead.notes ?? "");
    setPipelineStage(lead.pipeline_stage || "new_enquiry");
  }, [lead]);

  return (
    <form
      className="mt-4 space-y-3 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] p-3"
      onSubmit={(e) => {
        e.preventDefault();
        setOk(false);
        setMsg(null);
        start(async () => {
          const res = await saveStaffLeadAction({
            leadId: lead.id,
            phone,
            email,
            destination,
            course,
            studyLevel: "",
            englishTest: "",
            source,
            university: "",
            intake,
            budget: "",
            score: "",
            pipelineStage,
            nextAction: "",
            notes,
          });
          if (res.ok) {
            setOk(true);
            setMsg(res.message || "Saved successfully.");
            onSaved({
              student_phone: phone || null,
              student_email: email || null,
              destination: destination || null,
              course_interest: course || null,
              intake: intake || null,
              source: source || null,
              notes: notes || null,
              pipeline_stage: pipelineStage,
            });
          } else {
            setMsg(res.message);
          }
        });
      }}
    >
      <p className="text-xs font-semibold text-[var(--text-secondary)]">Edit and save profile</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {(
          [
            ["Phone", phone, setPhone],
            ["Email", email, setEmail],
            ["Destination", destination, setDestination],
            ["Programme", course, setCourse],
            ["Intake", intake, setIntake],
            ["Source", source, setSource],
          ] as const
        ).map(([label, value, set]) => (
          <label key={label} className="block">
            <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
              {label}
            </span>
            <input
              className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)]"
              value={value}
              onChange={(e) => set(e.target.value)}
            />
          </label>
        ))}
        <label className="block sm:col-span-2">
          <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
            Pipeline stage
          </span>
          <select
            className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)]"
            value={pipelineStage}
            onChange={(e) => setPipelineStage(e.target.value)}
          >
            {PIPELINE_STAGES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block sm:col-span-2">
          <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
            Notes
          </span>
          <textarea
            className="min-h-20 w-full rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)]"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </label>
      </div>
      <button
        type="submit"
        disabled={pending}
        className="inline-flex h-10 items-center rounded-lg bg-sky-500 px-4 text-sm font-semibold text-white disabled:opacity-60"
      >
        {pending ? "Saving…" : "Save profile"}
      </button>
      {msg ? (
        <p role={ok ? "status" : "alert"} className={`text-xs ${ok ? "text-emerald-700" : "text-rose-700"}`}>
          {msg}
        </p>
      ) : null}
    </form>
  );
}

function EntryList({ rows }: { rows: LeadFollowup[] }) {
  if (!rows.length) return <Empty text="No records saved yet." />;
  return (
    <ul className="space-y-2">
      {rows.map((row) => (
        <li key={row.id} className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 py-2 text-sm">
          <p className="whitespace-pre-wrap text-[var(--text-primary)]">{row.notes}</p>
          {row.outcome ? <p className="mt-1 text-xs text-[var(--text-muted)]">Outcome: {row.outcome}</p> : null}
          <p className="mt-1 text-[10px] text-[var(--text-muted)]">
            {fmt(row.created_at)}
            {row.next_followup_at ? ` · Due ${fmt(row.next_followup_at)}` : ""}
          </p>
        </li>
      ))}
    </ul>
  );
}

function DrawerPanel({
  lead,
  staffName,
  activeTab,
  followups,
  activities,
  onTab,
  onClose,
  onDelete,
  onFollowupSaved,
  onLeadPatched,
  allowRemovalRequest,
  redFlagsHref,
  canAssign,
  onAssignClick,
}: {
  lead: CentreLead;
  staffName: string;
  activeTab: TabId;
  followups: LeadFollowup[];
  activities: LeadActivity[];
  onTab: (tab: TabId) => void;
  onClose: () => void;
  onDelete: () => void;
  onFollowupSaved: (row: LeadFollowup) => void;
  onLeadPatched: (patch: Partial<CentreLead>) => void;
  allowRemovalRequest: boolean;
  redFlagsHref: string;
  canAssign: boolean;
  onAssignClick: () => void;
}) {
  const router = useRouter();
  const [flagPending, startFlag] = useTransition();
  const [invitePending, startInvite] = useTransition();
  const [flagMsg, setFlagMsg] = useState<string | null>(null);
  const [inviteMsg, setInviteMsg] = useState<string | null>(null);

  function sendToRedFlags() {
    setFlagMsg(null);
    const reason =
      lead.flag_reason?.trim() ||
      `Marked important from Lead Centre (${lead.student_name})`;
    startFlag(async () => {
      const res = await flagLeadAction(lead.id, reason);
      if (res.ok) {
        onLeadPatched({ is_flagged: true, flag_reason: reason });
        markAppNavigation();
        router.push(redFlagsHref);
        router.refresh();
      } else {
        setFlagMsg(res.message);
      }
    });
  }

  function inviteToPortal() {
    setInviteMsg(null);
    startInvite(async () => {
      const res = await inviteStudentPortalAction({ leadId: lead.id });
      setInviteMsg(res.message);
      if (res.ok && res.userId) {
        onLeadPatched({ student_user_id: res.userId });
        router.refresh();
      }
    });
  }

  const calls = followups.filter((f) => f.interaction_type === "call");
  const noteRows = followups.filter((f) => f.interaction_type === "note");
  const messages = followups.filter((f) =>
    ["whatsapp", "email", "message"].includes(f.interaction_type),
  );
  const reminders = followups.filter((f) => Boolean(f.next_followup_at));
  const courseRows = taggedEntries(followups, "Courses");
  const interestUpdates = followups.filter(
    (f) =>
      Boolean(f.outcome) &&
      (f.outcome!.startsWith("student_") ||
        f.outcome === "course_interest" ||
        f.outcome === "course_shortlist"),
  );
  const counsellingRows = taggedEntries(followups, "Counselling");
  const paymentRows = taggedEntries(followups, "Payments");
  const documentRows = taggedEntries(followups, "Documents");
  const reenquiryRows = taggedEntries(followups, "Re-Enquiries");
  const otherRows = taggedEntries(followups, "Other Services");
  const applicationRows = taggedEntries(followups, "Applications");
  const counts: Partial<Record<TabId, number>> = {
    timeline: followups.length,
    staff: lead.assigned_to ? 1 : 0,
    reminder: reminders.length,
    notes: noteRows.length || (lead.notes ? 1 : 0),
    courses: courseRows.length + interestUpdates.length,
    counselling: counsellingRows.length,
    payments: paymentRows.length,
    documents: documentRows.length,
    messages: messages.length,
    phone_calls: calls.length,
    activity: activities.length,
    interactions: followups.length,
    reenquiries: reenquiryRows.length,
    other: otherRows.length,
    applications: applicationRows.length,
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        type="button"
        aria-label="Close lead drawer"
        className="absolute inset-0 bg-black/55 backdrop-blur-[1px]"
        onClick={onClose}
      />
      <section
        role="dialog"
        aria-modal="true"
        aria-label={`${lead.student_name} lead details`}
        className="relative flex h-full w-full max-w-5xl flex-col border-l border-[var(--border)] bg-[var(--bg-surface)] shadow-2xl"
      >
        <header className="flex shrink-0 flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] px-4 py-3">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-sky-100 text-base font-bold text-sky-800">
              {lead.student_name.trim().charAt(0).toUpperCase() || "?"}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-lg font-bold text-[var(--text-primary)]">{lead.student_name}</h2>
                <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-900 dark:text-amber-100">
                  {getLeadStatusLabel(lead.status)}
                </span>
                {lead.student_user_id ? (
                  <span className="rounded-full border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-900 dark:text-sky-100">
                    Student Portal
                  </span>
                ) : null}
              </div>
              <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--text-muted)]">
                <span className="font-mono">ID: {lead.id}</span>
                {lead.student_email ? <span>{lead.student_email}</span> : null}
                {lead.student_phone ? (
                  <button type="button" className="text-sky-700 hover:underline" onClick={() => onTab("phone_calls")}>
                    {lead.student_phone}
                  </button>
                ) : null}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StaffStatusSelect
              leadId={lead.id}
              status={lead.status}
              onStatusChange={(next) => onLeadPatched({ status: next })}
            />
            <button
              type="button"
              disabled={invitePending || Boolean(lead.student_user_id)}
              onClick={inviteToPortal}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-sky-400 bg-sky-600 px-3 text-xs font-bold text-white hover:bg-sky-500 disabled:opacity-60"
              title={
                lead.student_user_id
                  ? "Already linked to Student Portal"
                  : "Create or link Student Portal account"
              }
            >
              <UserRound className="size-3.5" />
              {lead.student_user_id
                ? "Portal linked"
                : invitePending
                  ? "Inviting…"
                  : "Invite to Portal"}
            </button>
            {lead.is_flagged ? (
              <button
                type="button"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3 text-xs font-semibold text-red-800 hover:bg-red-100"
                onClick={() => {
                  markAppNavigation();
                  router.push(redFlagsHref);
                }}
                title="Open Red Flags"
              >
                <Flag className="size-3.5" />
                Flagged · view
              </button>
            ) : (
              <button
                type="button"
                disabled={flagPending}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-400 bg-red-600 px-3 text-xs font-bold text-white hover:bg-red-500 disabled:opacity-60"
                onClick={sendToRedFlags}
                title="Send this lead to Red Flags"
              >
                <Flag className="size-3.5" />
                {flagPending ? "Saving…" : "Flag"}
              </button>
            )}
            {allowRemovalRequest ? (
              <IconBtn label="Delete or remove lead" danger onClick={onDelete}>
                <Trash2 className="size-4" />
              </IconBtn>
            ) : null}
            <button
              type="button"
              className="rounded-lg p-2 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
              aria-label="Close"
              onClick={onClose}
            >
              <X className="size-4" />
            </button>
          </div>
        </header>

        {flagMsg ? (
          <p
            role="alert"
            className="border-b border-red-200 bg-red-50 px-4 py-2 text-xs font-medium text-red-900"
          >
            {flagMsg}
          </p>
        ) : null}
        {inviteMsg ? (
          <p
            role="status"
            className="border-b border-sky-200 bg-sky-50 px-4 py-2 text-xs font-medium text-sky-950 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-100"
          >
            {inviteMsg}
          </p>
        ) : null}

        <div className="grid min-h-0 flex-1 lg:grid-cols-[14rem_minmax(0,1fr)]">
          <nav className="max-h-full space-y-0.5 overflow-y-auto border-b border-[var(--border)] p-2 lg:border-b-0 lg:border-r">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              const count = counts[tab.id];
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onTab(tab.id)}
                  className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition ${
                    active ? "bg-sky-500 text-white" : "text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
                  }`}
                >
                  <Icon className="size-3.5 shrink-0 opacity-80" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{tab.label}</span>
                  {count ? (
                    <span className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${active ? "bg-white/20" : "bg-[var(--bg-elevated)] text-[var(--text-muted)]"}`}>
                      {count}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          <div className="max-h-full overflow-y-auto p-4">
            {activeTab === "profile" ? (
              <div>
                <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
                  <UserRound className="size-4" /> Profile Details
                </h3>
                <div className="grid gap-x-6 sm:grid-cols-2">
                  <Field
                    label="Mobile"
                    value={
                      lead.student_phone ? (
                        <button type="button" className="text-sky-700 hover:underline" onClick={() => onTab("phone_calls")}>
                          {lead.student_phone}
                        </button>
                      ) : (
                        "-"
                      )
                    }
                  />
                  <Field label="Alternate phone" value="-" />
                  <Field label="Email" value={lead.student_email} />
                  <Field label="Alternate email" value="-" />
                  <Field label="First / full name" value={lead.student_name} emphasize />
                  <Field label="Destination" value={lead.destination} />
                  <Field label="University" value={lead.university} />
                  <Field label="Intake" value={lead.intake} />
                  <Field label="Programme interest" value={lead.course_interest} />
                  <Field
                    label="Student interest type"
                    value={lead.student_interest_type}
                  />
                  <Field
                    label="Interest submitted"
                    value={
                      lead.student_interest_submitted_at
                        ? fmt(lead.student_interest_submitted_at)
                        : null
                    }
                  />
                  <Field label="Source" value={lead.source} />
                  <Field label="Assigned to" value={staffName} emphasize />
                  <Field label="Status" value={getLeadStatusLabel(lead.status)} emphasize />
                  <Field
                    label="Pipeline stage"
                    value={
                      PIPELINE_STAGES.find((s) => s.value === lead.pipeline_stage)?.label ??
                      lead.pipeline_stage ??
                      "-"
                    }
                  />
                  <Field label="Flag reason" value={lead.flag_reason} />
                  <Field label="Notes" value={lead.notes} />
                  <Field label="Created" value={fmt(lead.created_at)} />
                </div>
                <ProfileSaveForm lead={lead} onSaved={onLeadPatched} />
              </div>
            ) : null}

            {activeTab === "timeline" || activeTab === "interactions" ? (
              <div>
                <h3 className="mb-3 text-sm font-bold text-[var(--text-primary)]">
                  {activeTab === "timeline" ? "Timeline" : "Interaction Logs"}
                </h3>
                {!followups.length ? (
                  <Empty text="No interactions logged yet." />
                ) : (
                  <ol className="relative space-y-4 border-l border-[var(--border)] pl-4">
                    {followups.map((f) => (
                      <li key={f.id} className="relative">
                        <span className="absolute -left-[1.35rem] top-1 size-2.5 rounded-full bg-sky-500" />
                        <p className="text-sm font-semibold capitalize text-[var(--text-primary)]">
                          {f.interaction_type.replace(/_/g, " ")} logged
                          {f.outcome ? `: ${f.outcome}` : ""}
                        </p>
                        <p className="mt-0.5 whitespace-pre-wrap text-xs text-[var(--text-secondary)]">{f.notes}</p>
                        <p className="mt-1 text-[10px] text-[var(--text-muted)]">{fmt(f.created_at)}</p>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            ) : null}

            {activeTab === "staff" ? (
              <div>
                <h3 className="mb-3 text-sm font-bold text-[var(--text-primary)]">Assigned Staff</h3>
                {lead.assigned_to ? (
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-[var(--text-primary)]">{staffName}</p>
                        <p className="text-xs text-[var(--text-muted)]">Current assignee</p>
                      </div>
                      <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                        Current
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-amber-500/40 bg-amber-500/10 p-3">
                    <p className="font-semibold text-amber-900 dark:text-amber-100">Unassigned</p>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      No counsellor is assigned to this lead yet.
                    </p>
                    {canAssign ? (
                      <button
                        type="button"
                        onClick={onAssignClick}
                        className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-xl bg-sky-600 px-3 text-xs font-bold text-white hover:bg-sky-500"
                      >
                        <UserPlus className="size-3.5" aria-hidden />
                        Assign to staff
                      </button>
                    ) : null}
                  </div>
                )}
              </div>
            ) : null}

            {activeTab === "reminder" ? (
              <div className="space-y-3">
                <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
                  <Bell className="size-4" /> Reminders
                </h3>
                <LogForm
                  leadId={lead.id}
                  type="other"
                  buttonLabel="Add reminder"
                  placeholder="Call back about documents…"
                  requireDue
                  tag="Reminder"
                  onSaved={onFollowupSaved}
                />
                <EntryList rows={reminders} />
              </div>
            ) : null}

            {activeTab === "notes" ? (
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-[var(--text-primary)]">Notes</h3>
                {lead.notes ? (
                  <p className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-3 text-sm whitespace-pre-wrap text-[var(--text-secondary)]">
                    {lead.notes}
                  </p>
                ) : null}
                <LogForm
                  leadId={lead.id}
                  type="note"
                  buttonLabel="Add note"
                  placeholder="Write a note…"
                  onSaved={onFollowupSaved}
                />
                <EntryList rows={noteRows} />
              </div>
            ) : null}

            {activeTab === "phone_calls" ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
                    <PhoneCall className="size-4 text-sky-600" />
                    Phone Call Records
                  </h3>
                  {lead.student_phone ? (
                    <a
                      href={`tel:${lead.student_phone}`}
                      className="inline-flex h-10 items-center gap-2 rounded-lg bg-sky-500 px-4 text-sm font-semibold text-white hover:bg-sky-600"
                    >
                      <Phone className="size-4" />
                      Call {lead.student_phone}
                    </a>
                  ) : (
                    <span className="text-xs text-[var(--text-muted)]">No phone on file</span>
                  )}
                </div>
                <LogForm
                  leadId={lead.id}
                  type="call"
                  buttonLabel="Log call"
                  placeholder="Call summary…"
                  showCallFields
                  onSaved={onFollowupSaved}
                />
                <EntryList rows={calls} />
              </div>
            ) : null}

            {activeTab === "ai_calls" ? (
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-[var(--text-primary)]">AI Call Records</h3>
                <LogForm
                  leadId={lead.id}
                  type="call"
                  buttonLabel="Log AI call"
                  placeholder="AI call summary…"
                  showCallFields
                  tag="AI Call"
                  onSaved={onFollowupSaved}
                />
                <EntryList rows={calls.filter((c) => c.notes.includes("[AI Call]"))} />
              </div>
            ) : null}

            {activeTab === "messages" ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">Messages</h3>
                  {lead.student_phone ? (
                    <a
                      href={`https://wa.me/${lead.student_phone.replace(/\D/g, "")}`}
                      className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-700"
                    >
                      Open WhatsApp
                    </a>
                  ) : null}
                </div>
                <LogForm
                  leadId={lead.id}
                  type="whatsapp"
                  buttonLabel="Log message"
                  placeholder="Message content…"
                  onSaved={onFollowupSaved}
                />
                <EntryList rows={messages} />
              </div>
            ) : null}

            {activeTab === "activity" ? (
              <div className="space-y-6">
                <LeadInterestUpdatesPanel
                  leadId={lead.id}
                  followups={followups}
                  studentName={lead.student_name}
                />
                <div>
                  <h3 className="mb-3 text-sm font-bold text-[var(--text-primary)]">Activity Logs</h3>
                  {!activities.length ? (
                    <Empty text="No activity entries." />
                  ) : (
                    <ul className="space-y-2">
                      {activities.map((a) => (
                        <li key={a.id} className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm">
                          <p className="font-semibold capitalize text-[var(--text-primary)]">
                            {a.action} · {a.entity_type.replace(/_/g, " ")}
                          </p>
                          <p className="text-xs text-[var(--text-muted)]">
                            {a.actor_name || "System"} · {fmt(a.created_at)}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            ) : null}

            {activeTab === "applications" ? (
              <div className="space-y-3">
                <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
                  <FileText className="size-4" /> Applications
                </h3>
                <LogForm
                  leadId={lead.id}
                  type="other"
                  buttonLabel="Log application note"
                  placeholder="Application update…"
                  tag="Applications"
                  onSaved={onFollowupSaved}
                />
                <EntryList rows={applicationRows} />
              </div>
            ) : null}

            {activeTab === "courses" ? (
              <div className="space-y-6">
                <LeadStudentInterestsPanel
                  leadId={lead.id}
                  studentUserId={lead.student_user_id}
                  studentName={lead.student_name}
                  courseInterest={lead.course_interest}
                  destination={lead.destination}
                  university={lead.university}
                  interestType={lead.student_interest_type}
                  interestSubmittedAt={lead.student_interest_submitted_at}
                />
                <LeadInterestUpdatesPanel
                  leadId={lead.id}
                  followups={followups}
                  studentName={lead.student_name}
                />
                <div className="space-y-3 border-t border-[var(--border)] pt-4">
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    Staff shortlist notes
                  </h3>
                  <LogForm
                    leadId={lead.id}
                    type="other"
                    buttonLabel="Shortlist course"
                    placeholder="University / programme / country / intake…"
                    tag="Courses"
                    onSaved={onFollowupSaved}
                  />
                  <EntryList rows={courseRows} />
                </div>
              </div>
            ) : null}

            {activeTab === "counselling" ? (
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-[var(--text-primary)]">Counselling</h3>
                <LogForm
                  leadId={lead.id}
                  type="other"
                  buttonLabel="Log session"
                  placeholder="Topic / outcome…"
                  tag="Counselling"
                  onSaved={onFollowupSaved}
                />
                <EntryList rows={counsellingRows} />
              </div>
            ) : null}

            {activeTab === "payments" ? (
              <div className="space-y-3">
                <LeadAttachmentPanel leadId={lead.id} category="payments" title="Payments" />
                {paymentRows.length ? (
                  <div>
                    <p className="mb-2 text-xs font-semibold text-[var(--text-muted)]">
                      Earlier text notes
                    </p>
                    <EntryList rows={paymentRows} />
                  </div>
                ) : null}
              </div>
            ) : null}

            {activeTab === "documents" ? (
              <div className="space-y-3">
                <LeadAttachmentPanel leadId={lead.id} category="documents" title="Documents" />
                {documentRows.length ? (
                  <div>
                    <p className="mb-2 text-xs font-semibold text-[var(--text-muted)]">
                      Earlier text notes
                    </p>
                    <EntryList rows={documentRows} />
                  </div>
                ) : null}
              </div>
            ) : null}

            {activeTab === "reenquiries" ? (
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-[var(--text-primary)]">Re-Enquiries</h3>
                <LogForm
                  leadId={lead.id}
                  type="other"
                  buttonLabel="Log re-enquiry"
                  placeholder="Re-enquiry details…"
                  tag="Re-Enquiries"
                  onSaved={onFollowupSaved}
                />
                <EntryList rows={reenquiryRows} />
              </div>
            ) : null}

            {activeTab === "other" ? (
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-[var(--text-primary)]">Other Services</h3>
                <LogForm
                  leadId={lead.id}
                  type="other"
                  buttonLabel="Log entry"
                  placeholder="Other service details…"
                  tag="Other Services"
                  onSaved={onFollowupSaved}
                />
                <EntryList rows={otherRows} />
              </div>
            ) : null}
          </div>
        </div>
      </section>
    </div>
  );
}

export function StaffLeadCentre({
  leads,
  followupsByLead,
  activitiesByLead,
  emailsByLead: _emailsByLead = {},
  staffName,
  initialLeadId,
  initialTab,
  basePath = "/staff/leads/centre",
  backHref = "/staff/leads",
  backLabel = "My follow-ups only →",
  createLeadHref,
  assigneeNames = {},
  assignees = [],
  canAssign = false,
  allowRemovalRequest = true,
  allowLeadDelete = false,
  removalMode = "request",
  redFlagsHref,
}: {
  leads: CentreLead[];
  followupsByLead: Record<string, LeadFollowup[]>;
  activitiesByLead: Record<string, LeadActivity[]>;
  emailsByLead?: Record<string, CentreEmailMessage[]>;
  staffName: string;
  initialLeadId?: string | null;
  initialTab?: string | null;
  basePath?: string;
  backHref?: string | null;
  backLabel?: string;
  createLeadHref?: string | null;
  assigneeNames?: Record<string, string>;
  /** Active staff list for HR/Admin assign dialog. */
  assignees?: StaffAssignee[];
  canAssign?: boolean;
  allowRemovalRequest?: boolean;
  /** Admin only: permanently delete the lead. */
  allowLeadDelete?: boolean;
  /** Staff: request HR/Admin approval. HR/Admin: unassign immediately. */
  removalMode?: "request" | "unassign";
  redFlagsHref?: string;
}) {
  const resolvedRedFlagsHref =
    redFlagsHref ??
    (basePath.startsWith("/hr/")
      ? "/hr/leads/red-flags"
      : basePath.startsWith("/admin/")
        ? "/admin/leads/red-flags"
        : "/staff/leads/red-flags");
  const router = useRouter();
  const searchParams = useSearchParams();
  const filterParam = searchParams.get("filter");
  const initialFilter =
    filterParam === "organic" ||
    filterParam === "active" ||
    filterParam === "future"
      ? filterParam
      : "all";
  const [query, setQuery] = useState(searchParams.get("q") ?? "");
  const [filter, setFilter] = useState<"all" | "organic" | "active" | "future">(
    initialFilter,
  );
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<string | null>(null);
  const [leadRows, setLeadRows] = useState(leads);
  const [followupMap, setFollowupMap] = useState(followupsByLead);
  const [removalTarget, setRemovalTarget] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [removalError, setRemovalError] = useState<string | null>(null);
  const [assignTarget, setAssignTarget] = useState<CentreLead | null>(null);
  const [assignError, setAssignError] = useState<string | null>(null);
  const [assignPending, startAssign] = useTransition();
  const [nameMap, setNameMap] = useState(assigneeNames);
  const drawerPushRef = useState({ depth: 0 })[0];

  useEffect(() => {
    setNameMap(assigneeNames);
  }, [assigneeNames]);

  function assigneeLabel(assignedTo: string | null | undefined) {
    if (!assignedTo) return "Unassigned";
    return nameMap[assignedTo] ?? staffName;
  }

  function openAssign(item: CentreLead) {
    if (!canAssign || item.assigned_to) return;
    setAssignError(null);
    setAssignTarget(item);
  }

  function confirmAssign(staffId: string) {
    if (!assignTarget) return;
    const leadId = assignTarget.id;
    setAssignError(null);
    startAssign(async () => {
      const res = await assignLeadToStaffAction(leadId, staffId);
      if (!res.ok) {
        setAssignError(res.message);
        return;
      }
      setLeadRows((rows) =>
        rows.map((row) =>
          row.id === leadId ? { ...row, assigned_to: staffId } : row,
        ),
      );
      const person = assignees.find((s) => s.id === staffId);
      if (person) {
        const label =
          [person.first_name, person.last_name]
            .filter((part): part is string => Boolean(part?.trim()))
            .join(" ")
            .trim() || person.work_email || "Staff";
        setNameMap((prev) => ({ ...prev, [staffId]: label }));
      }
      setAssignTarget(null);
      setNotice(res.message);
      router.refresh();
    });
  }

  useEffect(() => {
    setLeadRows(leads);
  }, [leads]);

  useEffect(() => {
    setFollowupMap(followupsByLead);
  }, [followupsByLead]);

  // Restore filter/search when browser Back restores URL params.
  useEffect(() => {
    const nextFilter =
      filterParam === "organic" ||
      filterParam === "active" ||
      filterParam === "future"
        ? filterParam
        : "all";
    setFilter(nextFilter);
    setQuery(searchParams.get("q") ?? "");
  }, [filterParam, searchParams]);

  const selectedId = searchParams.get("lead") || initialLeadId || null;
  const rawTab = searchParams.get("tab") || initialTab || "profile";
  // Removed Email tab - old ?tab=emails links land on Documents.
  const tabParam = (rawTab === "emails" ? "documents" : rawTab) as TabId;
  const activeTab = TABS.some((t) => t.id === tabParam) ? tabParam : "profile";

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return leadRows.filter((l) => {
      if (filter === "organic") {
        const category = String(l.lead_category ?? l.source ?? "").toLowerCase();
        if (category !== "organic") return false;
      }
      if (filter === "active" && ["unqualified", "converted"].includes(l.status)) return false;
      if (filter === "future" && l.status !== "new") return false;
      if (!q) return true;
      return [l.student_name, l.student_email, l.student_phone, l.id]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [leadRows, query, filter]);

  const lead = selectedId ? leadRows.find((l) => l.id === selectedId) ?? null : null;
  const followups = lead ? followupMap[lead.id] ?? [] : [];
  const activities = lead ? activitiesByLead[lead.id] ?? [] : [];
  function appendFollowup(row: LeadFollowup) {
    setFollowupMap((prev) => {
      const existing = prev[row.lead_id] ?? [];
      if (existing.some((f) => f.id === row.id)) return prev;
      return { ...prev, [row.lead_id]: [row, ...existing] };
    });
  }

  function patchLead(id: string, patch: Partial<CentreLead>) {
    setLeadRows((prev) => prev.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  }

  function writeCentreParams(
    mutate: (params: URLSearchParams) => void,
    mode: "push" | "replace",
    overrides?: {
      filter?: "all" | "organic" | "active" | "future";
      query?: string;
    },
  ) {
    const params = new URLSearchParams(searchParams.toString());
    mutate(params);
    const nextFilter = overrides?.filter ?? filter;
    const nextQuery = (overrides?.query ?? query).trim();
    if (nextFilter !== "all") params.set("filter", nextFilter);
    else params.delete("filter");
    if (nextQuery) params.set("q", nextQuery);
    else params.delete("q");
    const qs = params.toString();
    const url = qs ? `${basePath}?${qs}` : basePath;
    if (mode === "push") {
      markAppNavigation();
      drawerPushRef.depth += 1;
      router.push(url, { scroll: false });
    } else {
      router.replace(url, { scroll: false });
    }
  }

  function openLead(id: string, tab: TabId = "profile") {
    const prevLead = searchParams.get("lead");
    writeCentreParams((params) => {
      params.set("lead", id);
      params.set("tab", tab);
    }, prevLead === id ? "replace" : "push");
  }

  function closeDrawer() {
    if (drawerPushRef.depth > 0) {
      drawerPushRef.depth -= 1;
      router.back();
      return;
    }
    writeCentreParams((params) => {
      params.delete("lead");
      params.delete("tab");
    }, "replace");
  }

  function setTab(tab: TabId) {
    if (!lead) return;
    writeCentreParams((params) => {
      params.set("lead", lead.id);
      params.set("tab", tab);
    }, "replace");
  }

  function setFilterAndUrl(next: "all" | "organic" | "active" | "future") {
    setFilter(next);
    writeCentreParams(() => {}, "replace", { filter: next });
  }

  function setQueryAndUrl(next: string) {
    setQuery(next);
    writeCentreParams(() => {}, "replace", { query: next });
  }

  function handleDelete(id: string, name: string) {
    setRemovalError(null);
    setRemovalTarget({ id, name });
  }

  function closeRemovalModal() {
    if (pending) return;
    setRemovalTarget(null);
    setRemovalError(null);
  }

  function confirmRemoval() {
    if (!removalTarget) return;
    const isDelete = allowLeadDelete;
    const isRequest = !isDelete && removalMode === "request";
    const { id, name } = removalTarget;
    setNotice(null);
    setRemovalError(null);
    start(async () => {
      const res = isDelete
        ? await fetch("/api/admin/leads/delete", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ leadId: id }),
          })
            .then(async (response) => {
              const body = (await response.json()) as {
                status?: string;
                message?: string;
              };
              return {
                status: response.ok && body.status === "success" ? "success" : "error",
                message: body.message,
              } as const;
            })
            .catch(() => ({
              status: "error" as const,
              message: "Could not delete this lead.",
            }))
        : isRequest
          ? await requestLeadRemovalAction(id)
          : await unassignLeadAction(id);
      if (res.status === "success") {
        setRemovalTarget(null);
        setNotice(
          res.message ??
            (isDelete
              ? `“${name}” was deleted.`
              : isRequest
                ? `Removal request sent for “${name}”.`
                : `“${name}” is now unassigned.`),
        );
        if (isDelete) {
          setLeadRows((rows) => rows.filter((row) => row.id !== id));
          if (searchParams.get("lead") === id) closeDrawer();
          return;
        }
        router.refresh();
      } else {
        setRemovalError(
          res.message ??
            (isDelete
              ? "Could not delete this lead."
              : isRequest
                ? "Could not submit removal request."
                : "Could not unassign this lead."),
        );
      }
    });
  }

  return (
    <div className="lead-workspace -mx-1" data-lead-workspace="centre">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--text-muted)]">
            CRM · Student pipeline
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">Lead Centre</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Every enquiry with its status. Use the card icons to open profile, reminders, calls, or applications.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {createLeadHref ? (
            <Link
              href={createLeadHref}
              className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-600"
            >
              + New lead
            </Link>
          ) : null}
          {backHref ? (
            <HistoryAwareLink
              href={backHref}
              className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
            >
              {backLabel}
            </HistoryAwareLink>
          ) : null}
        </div>
      </div>

      {notice ? (
        <p
          role="status"
          className="mb-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-sm font-medium text-emerald-700 dark:text-emerald-300"
        >
          {notice}
        </p>
      ) : null}

      <div className="mb-3 flex flex-wrap gap-1.5">
        {(
          [
            ["all", `All (${leadRows.length})`],
            ["organic", "Organic"],
            ["active", "Active"],
            ["future", "Future Prospect"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilterAndUrl(id)}
            className={`lead-chip ${filter === id ? "lead-chip-active" : ""}`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mb-3">
        <input
          className="lead-input max-w-xl"
          placeholder="Search name, email, phone or ID…"
          value={query}
          onChange={(e) => setQueryAndUrl(e.target.value)}
        />
      </div>

      <div className="space-y-3">
        {filtered.map((item) => {
          const source = item.source || "";
          return (
            <article
              key={item.id}
              role="button"
              tabIndex={0}
              onClick={() => openLead(item.id, "profile")}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  openLead(item.id, "profile");
                }
              }}
              className="lead-card cursor-pointer rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 transition hover:border-sky-400"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sm font-bold text-sky-800">
                    {item.student_name.trim().charAt(0).toUpperCase() || "?"}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-base font-bold text-[var(--text-primary)]">{item.student_name}</span>
                      <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold capitalize text-amber-900 dark:text-amber-100">
                        {getLeadStatusLabel(item.status)}
                      </span>
                      {source ? (
                        <span className="rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] font-semibold capitalize text-[var(--text-secondary)]">
                          {source}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 font-mono text-[10px] text-[var(--text-muted)]">ID: {item.id}</p>
                  </div>
                </div>
              </div>

              <div className="mt-3 grid gap-3 border-t border-[var(--border)] pt-3 sm:grid-cols-2 xl:grid-cols-4">
                <div>
                  <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]">Contact</p>
                  {item.student_phone ? (
                    <button
                      type="button"
                      className="block truncate text-xs font-semibold text-sky-700 hover:underline"
                      onClick={(e) => {
                        e.stopPropagation();
                        openLead(item.id, "phone_calls");
                      }}
                    >
                      {item.student_phone}
                    </button>
                  ) : (
                    <p className="text-xs text-[var(--text-muted)]">No phone</p>
                  )}
                  <p className="mt-1 truncate text-xs font-medium text-[var(--text-primary)]">{item.student_email || "No email"}</p>
                </div>
                <div>
                  <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]">Preferences</p>
                  <p className="text-xs font-medium text-[var(--text-primary)]">Country: {item.destination || "-"}</p>
                  <p className="mt-1 text-xs font-medium text-[var(--text-primary)]">Program: {item.course_interest || "-"}</p>
                </div>
                <div>
                  <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]">Stage</p>
                  <p className="text-xs font-medium text-[var(--text-primary)]">{item.pipeline_stage || getLeadStatusLabel(item.status)}</p>
                  <p className="mt-1 text-xs font-medium text-[var(--text-primary)]">Intake: {item.intake || "-"}</p>
                </div>
                <div>
                  <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]">Application status</p>
                  <p className="text-xs font-medium text-[var(--text-secondary)]">No Applications</p>
                </div>
              </div>

              <footer className="mt-3 flex flex-col gap-3 border-t border-[var(--border)] pt-3 xl:flex-row xl:items-center xl:justify-between">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] font-medium text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarDays className="size-3.5" aria-hidden />
                    {fmt(item.created_at)}
                  </span>
                  {!item.assigned_to && canAssign ? (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-500/20 dark:text-amber-100"
                      onClick={(e) => {
                        e.stopPropagation();
                        openAssign(item);
                      }}
                    >
                      <UserRound className="size-3.5" aria-hidden />
                      Unassigned · Assign
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1.5">
                      <UserRound className="size-3.5" aria-hidden />
                      {assigneeLabel(item.assigned_to)}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                  {!item.assigned_to && canAssign ? (
                    <button
                      type="button"
                      className="lead-chip inline-flex h-8 items-center gap-1.5 px-2.5 text-[11px] text-sky-700"
                      onClick={() => openAssign(item)}
                    >
                      <UserPlus className="size-3.5" aria-hidden />
                      Assign
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="lead-chip inline-flex h-8 items-center gap-1.5 px-2.5 text-[11px]"
                    onClick={() => openLead(item.id, "profile")}
                  >
                    <UserRound className="size-3.5" aria-hidden />
                    User Profile
                  </button>
                  <IconBtn label="Reminder" onClick={() => openLead(item.id, "reminder")}>
                    <Bell className="size-4" />
                  </IconBtn>
                  <IconBtn label="Phone call" onClick={() => openLead(item.id, "phone_calls")}>
                    <Phone className="size-4" />
                  </IconBtn>
                  <IconBtn label="Applications" onClick={() => openLead(item.id, "applications")}>
                    <FileText className="size-4" />
                  </IconBtn>
                  {allowLeadDelete || allowRemovalRequest ? (
                    <IconBtn
                      label={
                        allowLeadDelete
                          ? "Delete lead"
                          : removalMode === "unassign"
                            ? "Unassign lead"
                            : "Request removal"
                      }
                      danger
                      onClick={() => handleDelete(item.id, item.student_name)}
                    >
                      <Trash2 className="size-4" />
                    </IconBtn>
                  ) : null}
                </div>
              </footer>
            </article>
          );
        })}
        {!filtered.length ? (
          <div className="rounded-2xl border border-dashed border-[var(--border)] px-4 py-10">
            <Empty text="No leads match these filters." />
          </div>
        ) : null}
      </div>

      {lead ? (
        <DrawerPanel
          lead={lead}
          staffName={assigneeLabel(lead.assigned_to)}
          activeTab={activeTab}
          followups={followups}
          activities={activities}
          onTab={setTab}
          onClose={closeDrawer}
          onDelete={() => handleDelete(lead.id, lead.student_name)}
          onFollowupSaved={appendFollowup}
          onLeadPatched={(patch) => patchLead(lead.id, patch)}
          allowRemovalRequest={allowLeadDelete || allowRemovalRequest}
          redFlagsHref={resolvedRedFlagsHref}
          canAssign={canAssign}
          onAssignClick={() => openAssign(lead)}
        />
      ) : null}

      <AssignLeadDialog
        open={Boolean(assignTarget)}
        leadName={assignTarget?.student_name ?? "this lead"}
        staff={assignees}
        pending={assignPending}
        title="Assign lead"
        confirmLabel="Confirm"
        onCancel={() => setAssignTarget(null)}
        onConfirm={confirmAssign}
      />
      {assignError ? (
        <p className="fixed bottom-4 left-1/2 z-[90] -translate-x-1/2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-sm text-rose-700 shadow-lg">
          {assignError}
        </p>
      ) : null}

      {pending ? (
        <p className="sr-only" role="status">
          Updating…
        </p>
      ) : null}

      {removalTarget ? (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-[2px]"
          role="presentation"
          onClick={closeRemovalModal}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="lead-removal-title"
            className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-500">
                <AlertTriangle className="size-5" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <h2
                  id="lead-removal-title"
                  className="text-lg font-bold tracking-tight text-[var(--text-primary)]"
                >
                  {allowLeadDelete
                    ? "Delete this lead?"
                    : removalMode === "request"
                      ? "Request lead removal?"
                      : "Unassign this lead?"}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-secondary)]">
                  {allowLeadDelete ? (
                    <>
                      “{removalTarget.name}” and this lead’s follow-ups,
                      documents, and related records will be removed. This
                      cannot be undone.
                    </>
                  ) : removalMode === "request" ? (
                    <>
                      Send a removal request for{" "}
                      <span className="font-semibold text-[var(--text-primary)]">
                        {removalTarget.name}
                      </span>
                      . HR and Admin will review it. The lead stays on your list
                      until approved.
                    </>
                  ) : (
                    <>
                      Remove{" "}
                      <span className="font-semibold text-[var(--text-primary)]">
                        {removalTarget.name}
                      </span>{" "}
                      from the counsellor’s Lead Centre now. This unassigns the
                      lead immediately.
                    </>
                  )}
                </p>
              </div>
              <button
                type="button"
                className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                aria-label="Close"
                disabled={pending}
                onClick={closeRemovalModal}
              >
                <X className="size-4" />
              </button>
            </div>

            {removalError ? (
              <p
                role="alert"
                className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-600"
              >
                {removalError}
              </p>
            ) : null}

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={pending}
                onClick={closeRemovalModal}
                className="inline-flex h-10 items-center justify-center rounded-xl border border-[var(--border)] px-4 text-sm font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={confirmRemoval}
                className="inline-flex h-10 items-center justify-center rounded-xl bg-rose-600 px-4 text-sm font-bold text-white hover:bg-rose-500 disabled:opacity-50"
              >
                {pending
                  ? allowLeadDelete
                    ? "Deleting…"
                    : removalMode === "request"
                      ? "Sending…"
                      : "Unassigning…"
                  : allowLeadDelete
                    ? "Delete lead"
                    : removalMode === "request"
                      ? "Send request"
                      : "Unassign now"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
