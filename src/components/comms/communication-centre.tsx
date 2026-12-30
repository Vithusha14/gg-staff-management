"use client";

import Link from "next/link";
import { useState } from "react";
import { History, Mail, MessageCircle, MessagesSquare, Phone, Users } from "lucide-react";
import { EmailPanel } from "@/components/comms/email-panel";
import { UnifiedEmailPanel } from "@/components/comms/unified-email-panel";
import { HistoryPanel } from "@/components/comms/history-panel";
import { VoiceCallsPanel } from "@/components/comms/voice-calls-panel";
import { WhatsAppInbox } from "@/components/comms/whatsapp-inbox";
import { WhatsAppPanel } from "@/components/comms/whatsapp-panel";
import type {
  CommEmailTemplate,
  CommHistoryItem,
  CommLead,
  HubMailAccount,
} from "@/lib/comms/load-hub";
import type { MailSetup } from "@/lib/email/types";

type CentreTab = "whatsapp" | "voice" | "email" | "history";

const TABS: Array<{ id: CentreTab; label: string; icon: typeof Mail }> = [
  { id: "whatsapp", label: "WhatsApp", icon: MessageCircle },
  { id: "voice", label: "Voice Calls", icon: Phone },
  { id: "email", label: "Email", icon: Mail },
  { id: "history", label: "History", icon: History },
];

export function CommunicationCentre({
  roleLabel,
  currentUserName,
  mailAccounts,
  leads,
  templates,
  history,
  mailSetup,
  initialTab,
  gmailFlash,
  connectHref = "/workspace/team-chat",
  unifiedMail = false,
  homeHref = "/staff/dashboard",
}: {
  roleLabel: string;
  currentUserName: string;
  mailAccounts: HubMailAccount[];
  leads: CommLead[];
  templates: CommEmailTemplate[];
  history: CommHistoryItem[];
  mailSetup: MailSetup;
  initialTab?: string | null;
  gmailFlash?: string | null;
  connectHref?: string;
  unifiedMail?: boolean;
  homeHref?: string;
}) {
  const [tab, setTab] = useState<CentreTab>(() => {
    const match = TABS.find((t) => t.id === initialTab);
    if (match) return match.id;
    return gmailFlash ? "email" : "whatsapp";
  });

  return (
    <div className="space-y-4">
      <header className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm">
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
          Communication Centre
        </h1>
        <p className="mt-1 max-w-3xl text-sm font-medium text-[var(--text-secondary)]">
          WhatsApp, email, and calls in one place. Student and team chat live in GG Connect.
        </p>
        <p className="mt-1 text-xs font-semibold text-[var(--text-primary)]">
          {roleLabel} · {currentUserName}
        </p>
        <div className="mt-4 flex flex-wrap gap-1 border-b border-[var(--border)]">
          <Link
            href={connectHref}
            className="inline-flex items-center gap-1.5 border-b-2 border-transparent px-3 py-2.5 text-sm font-semibold text-[var(--accent)] hover:border-[var(--accent)]"
          >
            <MessagesSquare className="size-4" aria-hidden />
            Open GG Connect
          </Link>
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-semibold ${
                tab === t.id
                  ? "border-sky-500 text-sky-700"
                  : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              <t.icon className="size-4" aria-hidden />
              {t.label}
            </button>
          ))}
        </div>
      </header>

      {tab === "whatsapp" ? (
        <div className="space-y-4">
          <WhatsAppInbox />
          <WhatsAppPanel leads={leads} />
        </div>
      ) : null}
      {tab === "voice" ? <VoiceCallsPanel /> : null}
      {tab === "email" ? (
        <div className="space-y-3">
          {mailSetup.staffMailHref && !mailSetup.blocked ? (
            <Link href={mailSetup.staffMailHref} className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]">
              <Users className="size-3.5" /> View staff mailboxes
            </Link>
          ) : null}
          {unifiedMail ? (
            <UnifiedEmailPanel
              leads={leads}
              mailAccounts={mailAccounts}
              templates={templates}
              staffName={currentUserName}
              mailSetup={mailSetup}
              gmailFlash={gmailFlash}
              homeHref={homeHref}
            />
          ) : (
            <EmailPanel
              leads={leads}
              mailAccounts={mailAccounts}
              templates={templates}
              staffName={currentUserName}
              mailSetup={mailSetup}
              gmailFlash={gmailFlash}
            />
          )}
        </div>
      ) : null}
      {tab === "history" ? <HistoryPanel items={history} /> : null}
    </div>
  );
}
