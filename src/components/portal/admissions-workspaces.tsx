import {
  InterviewPrepForm,
  PaymentForm,
  PaymentStatusForm,
  SopForm,
  type InterviewPrepRow,
  type SopDraftRow,
} from "@/components/portal/admissions-forms";
import { StatusPill } from "@/components/portal/status-pill";
import { humanizeStatus } from "@/lib/admissions/application-status";
import { createClient } from "@/lib/supabase/server";

const money = (amount: number, currency: string) =>
  `${currency} ${amount.toLocaleString("en-LK", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export async function PaymentsWorkspace({ canCreate = true }: { canCreate?: boolean }) {
  const supabase = await createClient();
  const [payments, apps] = await Promise.all([
    supabase
      .from("application_payments")
      .select("id, student_name, payment_type, amount, currency, status, due_date, paid_at, reference, notes, created_at")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("student_applications")
      .select("id, application_number, student_name")
      .order("updated_at", { ascending: false })
      .limit(200),
  ]);

  const rows = payments.data ?? [];
  const today = new Date().toISOString().slice(0, 10);
  let pending = 0;
  let received = 0;
  let overdue = 0;
  for (const r of rows) {
    const amount = Number(r.amount ?? 0);
    if (r.status === "received") received += amount;
    else if (r.status === "pending") {
      pending += amount;
      if (r.due_date && String(r.due_date) < today) overdue += amount;
    } else if (r.status === "overdue") overdue += amount;
  }

  return (
    <div className="space-y-5">
      {payments.error ? (
        <p role="alert" className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          {payments.error.message}. Apply migration 20261216090000_final_position_portal_completion.sql in Supabase.
        </p>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-3">
        <Tile label="Pending" value={pending.toLocaleString("en-LK")} />
        <Tile label="Received" value={received.toLocaleString("en-LK")} />
        <Tile label="Overdue" value={overdue.toLocaleString("en-LK")} />
      </div>
      <div className={canCreate ? "grid gap-5 xl:grid-cols-[0.9fr_1.1fr]" : ""}>
        {canCreate ? (
          <PaymentForm
            applications={(apps.data ?? []).map((a) => ({
              id: String(a.id),
              label: `${String(a.application_number)} · ${String(a.student_name)}`,
            }))}
          />
        ) : null}
        <ul className="space-y-3">
          {rows.length === 0 ? (
            <li className="rounded-2xl border border-dashed border-[var(--border)] px-4 py-10 text-center text-sm text-[var(--text-muted)]">
              No payments recorded yet.
            </li>
          ) : null}
          {rows.map((r) => (
            <li key={String(r.id)} className="space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-bold">{String(r.student_name)}</p>
                  <p className="text-xs capitalize text-[var(--text-muted)]">{humanizeStatus(String(r.payment_type))}</p>
                </div>
                <div className="text-right">
                  <p className="font-bold tabular-nums">{money(Number(r.amount ?? 0), String(r.currency ?? "LKR"))}</p>
                  <StatusPill value={String(r.status)} />
                </div>
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                {r.due_date ? `Due ${String(r.due_date)}` : "No due date"}
                {r.paid_at ? ` · Paid ${new Date(String(r.paid_at)).toLocaleDateString("en-LK", { timeZone: "Asia/Colombo" })}` : ""}
                {r.reference ? ` · Ref ${String(r.reference)}` : ""}
              </p>
              {r.notes ? <p className="text-sm text-[var(--text-secondary)]">{String(r.notes)}</p> : null}
              {canCreate ? <PaymentStatusForm id={String(r.id)} status={String(r.status)} /> : null}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
      <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">{label}</p>
      <p className="mt-2 text-xl font-bold tabular-nums">{value}</p>
    </div>
  );
}

export async function SopWorkspace({ canDelete = false }: { canDelete?: boolean }) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sop_drafts")
    .select("id, student_name, target_university, course_name, status, reviewer_notes, sections, updated_at")
    .order("updated_at", { ascending: false })
    .limit(50);

  const drafts: SopDraftRow[] = (data ?? []).map((d) => ({
    id: String(d.id),
    student_name: String(d.student_name),
    target_university: d.target_university == null ? null : String(d.target_university),
    course_name: d.course_name == null ? null : String(d.course_name),
    status: String(d.status),
    reviewer_notes: d.reviewer_notes == null ? null : String(d.reviewer_notes),
    sections: (d.sections && typeof d.sections === "object" ? d.sections : {}) as Record<string, string>,
  }));

  return (
    <div className="space-y-5">
      {error ? (
        <p role="alert" className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          {error.message}. Apply migration 20261216090000_final_position_portal_completion.sql in Supabase.
        </p>
      ) : null}
      <div className="grid gap-5 xl:grid-cols-[1fr_1fr]">
        <SopForm />
        <div className="space-y-3">
          <h3 className="text-sm font-bold">Saved SOP drafts ({drafts.length})</h3>
          {drafts.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">No drafts yet.</p>
          ) : null}
          {drafts.map((d) => (
            <details key={d.id} className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
              <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2">
                <span className="font-bold">
                  {d.student_name}
                  <span className="ml-2 text-xs font-normal text-[var(--text-muted)]">
                    {[d.target_university, d.course_name].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <StatusPill value={d.status} />
              </summary>
              <div className="mt-4">
                <SopForm draft={d} canDelete={canDelete} />
              </div>
            </details>
          ))}
        </div>
      </div>
    </div>
  );
}

function toLocalInput(iso: string | null) {
  if (!iso) return null;
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Colombo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
  return parts.replace(" ", "T");
}

export async function InterviewWorkspace() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("interview_preps")
    .select("id, student_name, university_name, platform, interview_at, outcome, notes, mock_done, checklist")
    .order("interview_at", { ascending: true, nullsFirst: false })
    .limit(50);

  const preps: InterviewPrepRow[] = (data ?? []).map((p) => ({
    id: String(p.id),
    student_name: String(p.student_name),
    university_name: p.university_name == null ? null : String(p.university_name),
    platform: p.platform == null ? null : String(p.platform),
    interview_at: toLocalInput(p.interview_at == null ? null : String(p.interview_at)),
    outcome: String(p.outcome),
    notes: p.notes == null ? null : String(p.notes),
    mock_done: Boolean(p.mock_done),
    checklist: (p.checklist && typeof p.checklist === "object" ? p.checklist : {}) as Record<string, boolean>,
  }));

  return (
    <div className="space-y-5">
      {error ? (
        <p role="alert" className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          {error.message}. Apply migration 20261216090000_final_position_portal_completion.sql in Supabase.
        </p>
      ) : null}
      <div className="grid gap-5 xl:grid-cols-[1fr_1fr]">
        <InterviewPrepForm />
        <div className="space-y-3">
          <h3 className="text-sm font-bold">Scheduled & past preparations ({preps.length})</h3>
          {preps.length === 0 ? <p className="text-sm text-[var(--text-muted)]">Nothing saved yet.</p> : null}
          {preps.map((p) => {
            const done = Object.values(p.checklist).filter(Boolean).length;
            return (
              <details key={p.id} className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
                <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2">
                  <span className="font-bold">
                    {p.student_name}
                    <span className="ml-2 text-xs font-normal text-[var(--text-muted)]">
                      {p.interview_at ? p.interview_at.replace("T", " ") : "No date"} · {done} steps done
                    </span>
                  </span>
                  <StatusPill value={p.outcome} />
                </summary>
                <div className="mt-4">
                  <InterviewPrepForm prep={p} />
                </div>
              </details>
            );
          })}
        </div>
      </div>
    </div>
  );
}
