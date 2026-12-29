"use client";

import { useState, type ReactNode } from "react";
import { ExternalLink, Eye, EyeOff, Loader2, Lock, Mail } from "lucide-react";
import { mailRequest } from "@/components/comms/mail-client";
import type { MailSetup } from "@/lib/email/types";

const field = "mt-1 h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]";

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
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] px-5 py-10">
      <div className="mx-auto max-w-sm">
        <div className="text-center">
          <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-[var(--accent)]/10 text-[var(--accent)]"><Mail className="size-6" /></span>
          <h2 className="mt-4 text-lg font-bold text-[var(--text-primary)]">Connect your work email</h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Read, reply and send emails with attachments without leaving the portal.{setup.adminVisible && setup.companyConfigured ? "" : " Only you can open your mailbox here."}
          </p>
        </div>

        {setup.companyConfigured ? (
          <form
            className="mt-6 space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <label className="block text-xs font-semibold text-[var(--text-secondary)]">
              Company email
              <input type="text" inputMode="email" autoComplete="off" autoCapitalize="none" spellCheck={false} required value={email} onChange={(event) => setEmail(event.target.value)} placeholder={`name@${domain}`} className={field} />
            </label>
            <div className="relative">
              <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                Email password
                <input type={visible ? "text" : "password"} autoComplete="new-password" required maxLength={256} value={password} onChange={(event) => setPassword(event.target.value)} className={`${field} pr-10`} />
              </label>
              <button type="button" aria-label={visible ? "Hide password" : "Show password"} onClick={() => setVisible(!visible)} className="absolute bottom-0 right-0 flex size-10 items-center justify-center text-[var(--text-muted)]">
                {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
            {setup.adminVisible ? (
              <p className="flex gap-2 rounded-xl bg-amber-500/10 px-3 py-2.5 text-xs font-medium leading-4 text-amber-800 dark:text-amber-200">
                <Eye className="mt-0.5 size-3.5 shrink-0" />
                Admins can view the emails in your connected company mailbox. They can&apos;t send or delete emails from it.
              </p>
            ) : null}
            {error ? <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-300">{error}</p> : null}
            <button type="submit" disabled={busy} className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] text-sm font-semibold text-white disabled:opacity-60">
              {busy ? <Loader2 className="size-4 animate-spin" /> : null} {busy ? "Connecting…" : "Connect email"}
            </button>
            <p className="flex gap-1.5 text-[11px] leading-4 text-[var(--text-muted)]">
              <Lock className="mt-0.5 size-3 shrink-0" />
              Use the same password you use for your company webmail. It is stored encrypted and removed when you disconnect.
            </p>
            {setup.webmailUrl ? (
              <a href={setup.webmailUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)]">Open webmail <ExternalLink className="size-3" /></a>
            ) : null}
          </form>
        ) : null}

        {setup.gmailConfigured ? (
          <div className={setup.companyConfigured ? "mt-6 border-t border-[var(--border)] pt-5 text-center" : "mt-6"}>
            {setup.companyConfigured ? <p className="mb-2 text-xs text-[var(--text-muted)]">Using Gmail?</p> : null}
            <button type="button" disabled={googlePending || busy} onClick={onGoogle} className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-[var(--border)] text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-60">
              {googlePending ? <Loader2 className="size-4 animate-spin" /> : null} Connect Gmail
            </button>
            <p className="mt-2 text-[11px] leading-4 text-[var(--text-muted)]">On the Google screen, tick &quot;Read, compose, and send emails from your Gmail account&quot;.{setup.adminVisible && setup.companyConfigured ? " Only you can open a Gmail mailbox here." : ""}</p>
          </div>
        ) : null}

        {!setup.companyConfigured && !setup.gmailConfigured ? (
          <p className="mt-6 rounded-xl bg-amber-500/10 px-4 py-3 text-center text-xs font-medium text-amber-800 dark:text-amber-200">
            Email setup is not finished yet. Ask an admin to finish the setup.
          </p>
        ) : null}
        {footer}
      </div>
    </section>
  );
}
