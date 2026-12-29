"use client";

import { useState, type ReactNode } from "react";
import { AtSign, ExternalLink, Eye, EyeOff, Inbox, KeyRound, Loader2, Lock, Mail, Paperclip, Send, ShieldCheck } from "lucide-react";
import { mailRequest } from "@/components/comms/mail-client";
import type { MailSetup } from "@/lib/email/types";

const field = "h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] pl-10 text-sm text-[var(--text-primary)] outline-none transition placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:ring-4 focus:ring-[var(--accent)]/15";
const icon = "pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[var(--text-muted)]";

const FEATURES = [
  { icon: Inbox, title: "Your inbox in the portal", text: "Read and organise your work emails in one place." },
  { icon: Send, title: "Send and reply", text: "Write new emails and answer conversations quickly." },
  { icon: Paperclip, title: "Attachments", text: "Open received files and attach your own." },
];

export function MailConnect({
  setup,
  initialEmail,
  googlePending,
  onGoogle,
  onConnected,
  footer,
}: {
  setup: MailSetup;
  initialEmail: string;
  googlePending: boolean;
  onGoogle: () => void;
  onConnected: (account: string) => void;
  footer?: ReactNode;
}) {
  const [email, setEmail] = useState(initialEmail || setup.suggestedEmail);
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const domain = setup.companyDomains[0] ?? "";

  async function submit() {
    setBusy(true);
    setError(null);
    const typed = email.trim().toLowerCase();
    const address = typed.includes("@") || !domain ? typed : `${typed}@${domain}`;
    setEmail(address);
    try {
      const result = await mailRequest<{ account: string }>("/api/mail/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: address, password }),
      });
      setPassword("");
      onConnected(result.account);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Your email could not be connected.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="@container mx-auto w-full max-w-4xl overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--bg-card)] shadow-sm">
      <div className="grid @2xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <aside className="relative overflow-hidden border-b border-[var(--border)] bg-gradient-to-br from-[var(--accent)]/15 via-[var(--accent)]/5 to-transparent p-6 sm:p-8 @2xl:border-b-0 @2xl:border-r">
          <span aria-hidden className="pointer-events-none absolute -right-16 -top-16 size-48 rounded-full bg-[var(--accent)]/10 blur-2xl" />
          <div className="relative">
            <span className="flex size-12 items-center justify-center rounded-2xl bg-[var(--accent)] text-white shadow-lg shadow-[var(--accent)]/30"><Mail className="size-6" /></span>
            <h2 className="mt-5 text-xl font-bold tracking-tight text-[var(--text-primary)]">Connect your work email</h2>
            <p className="mt-2 text-sm leading-6 text-[var(--text-secondary)]">Read, reply and send emails without leaving the portal.</p>
            <ul className="mt-7 hidden space-y-5 @2xl:block">
              {FEATURES.map((item) => (
                <li key={item.title} className="flex gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--bg-card)] text-[var(--accent)]"><item.icon className="size-4" aria-hidden /></span>
                  <div>
                    <p className="text-sm font-semibold text-[var(--text-primary)]">{item.title}</p>
                    <p className="mt-0.5 text-xs leading-5 text-[var(--text-secondary)]">{item.text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </aside>

        <div className="flex flex-col justify-center p-6 sm:p-8">
          {setup.companyConfigured ? (
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                void submit();
              }}
            >
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">Company email</span>
                <span className="relative block">
                  <AtSign className={icon} aria-hidden />
                  <input type="text" inputMode="email" autoComplete="off" autoCapitalize="none" spellCheck={false} required value={email} onChange={(event) => setEmail(event.target.value)} placeholder={`name@${domain}`} className={`${field} pr-3`} />
                </span>
              </label>
              <div className="relative">
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">Email password</span>
                  <span className="relative block">
                    <KeyRound className={icon} aria-hidden />
                    <input type={visible ? "text" : "password"} autoComplete="new-password" required maxLength={256} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Your webmail password" className={`${field} pr-11`} />
                  </span>
                </label>
                <button type="button" aria-label={visible ? "Hide password" : "Show password"} onClick={() => setVisible(!visible)} className="absolute bottom-0 right-0 flex size-11 items-center justify-center rounded-r-xl text-[var(--text-muted)] transition hover:text-[var(--text-primary)]">
                  {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
              {error ? <p role="alert" className="rounded-xl bg-rose-500/10 px-3 py-2.5 text-xs font-semibold text-rose-600 dark:text-rose-300">{error}</p> : null}
              <button type="submit" disabled={busy} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] text-sm font-semibold text-white shadow-md shadow-[var(--accent)]/25 transition hover:brightness-110 disabled:opacity-60">
                {busy ? <Loader2 className="size-4 animate-spin" /> : <Lock className="size-4" />} {busy ? "Connecting…" : "Connect email"}
              </button>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                <span className="inline-flex items-center gap-1.5"><ShieldCheck className="size-3.5 text-emerald-500" aria-hidden /> Password stored encrypted</span>
                {setup.webmailUrl ? (
                  <a href={setup.webmailUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] hover:underline">Open webmail <ExternalLink className="size-3" /></a>
                ) : null}
              </div>
            </form>
          ) : null}

          {setup.gmailConfigured ? (
            <div className={setup.companyConfigured ? "mt-6" : ""}>
              {setup.companyConfigured ? (
                <div className="mb-4 flex items-center gap-3 text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                  <span className="h-px flex-1 bg-[var(--border)]" /> or <span className="h-px flex-1 bg-[var(--border)]" />
                </div>
              ) : null}
              <button type="button" disabled={googlePending || busy} onClick={onGoogle} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] text-sm font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-elevated)] disabled:opacity-60">
                {googlePending ? <Loader2 className="size-4 animate-spin" /> : <Mail className="size-4 text-rose-500" />} Connect Gmail
              </button>
              <p className="mt-2 text-center text-[11px] leading-4 text-[var(--text-muted)]">On the Google screen, tick &quot;Read, compose, and send emails from your Gmail account&quot;.</p>
            </div>
          ) : null}

          {!setup.companyConfigured && !setup.gmailConfigured ? (
            <p className="rounded-xl bg-amber-500/10 px-4 py-3 text-center text-xs font-medium text-amber-800 dark:text-amber-200">
              Email setup is not finished yet. Ask an admin to finish the setup.
            </p>
          ) : null}
          {footer}
        </div>
      </div>
    </section>
  );
}
