"use client";

import { useMemo, useState } from "react";
import {
  GraduationCap,
  History,
  Mail,
  MessageCircle,
  MessageSquare,
  Phone,
} from "lucide-react";
import { CommunicationsHub } from "@/components/comms/communications-hub";
import { EmailPanel } from "@/components/comms/email-panel";
import { HistoryPanel } from "@/components/comms/history-panel";
import { LeadChatPanel } from "@/components/comms/lead-chat-panel";
import { VoiceCallsPanel } from "@/components/comms/voice-calls-panel";
import { WhatsAppPanel } from "@/components/comms/whatsapp-panel";
import type {
  CommEmailMessage,
  CommEmailTemplate,
  CommHistoryItem,
  CommLead,
  HubChannel,
  HubMailAccount,
  HubMessage,
  HubTeammate,
} from "@/lib/comms/load-hub";

type CentreTab =
  | "leadchat"
  | "whatsapp"
  | "voice"
  | "email"
  | "history"
  | "team";

const TABS: Array<{ id: CentreTab; label: string; icon: typeof Mail }> = [
  { id: "leadchat", label: "Lead Chat", icon: GraduationCap },
  { id: "whatsapp", label: "WhatsApp", icon: MessageCircle },
  { id: "voice", label: "Voice Calls", icon: Phone },
  { id: "email", label: "Email", icon: Mail },
  { id: "history", label: "History", icon: History },
  { id: "team", label: "Team", icon: MessageSquare },
];

export function CommunicationCentre({
  roleLabel,
  currentUserId,
  currentUserName,
  channels,
  messages,
  teammates,
  mailAccounts,
  leads,
  emailMessages,
  templates,
  history,
  setupNeeded,
  gmailConfigured,
  initialTab,
  gmailFlash,
  initialLeadId,
}: {
  roleLabel: string;
  currentUserId: string;
  currentUserName: string;
  channels: HubChannel[];
  messages: HubMessage[];
  teammates: HubTeammate[];
  mailAccounts: HubMailAccount[];
  leads: CommLead[];
  emailMessages: CommEmailMessage[];
  templates: CommEmailTemplate[];
  history: CommHistoryItem[];
  setupNeeded?: boolean;
  gmailConfigured: boolean;
  initialTab?: string | null;
  gmailFlash?: string | null;
  initialLeadId?: string | null;
}) {
  const startTab = useMemo<CentreTab>(() => {
    if (
      initialTab === "leadchat" ||
      initialTab === "whatsapp" ||
      initialTab === "voice" ||
      initialTab === "email" ||
      initialTab === "history" ||
      initialTab === "team"
    ) {
      return initialTab;
    }
    return "leadchat";
  }, [initialTab]);

  const [tab, setTab] = useState<CentreTab>(startTab);

  return (
    <div className="space-y-4">
      <header className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm">
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
          Communication Centre
        </h1>
        <p className="mt-1 max-w-3xl text-sm font-medium text-[var(--text-secondary)]">
          Lead portal chat, WhatsApp, email, calls, and team channels — in one place.
        </p>
        <p className="mt-1 text-xs font-semibold text-[var(--text-primary)]">
          {roleLabel} · {currentUserName}
        </p>
        <div className="mt-4 flex flex-wrap gap-1 border-b border-[var(--border)]">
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

      {tab === "leadchat" ? (
        <LeadChatPanel
          leads={leads}
          currentUserId={currentUserId}
          initialLeadId={initialLeadId}
        />
      ) : null}
      {tab === "whatsapp" ? <WhatsAppPanel leads={leads} /> : null}
      {tab === "voice" ? <VoiceCallsPanel /> : null}
      {tab === "email" ? (
        <EmailPanel
          leads={leads}
          mailAccounts={mailAccounts}
          messages={emailMessages}
          templates={templates}
          staffName={currentUserName}
          gmailConfigured={gmailConfigured}
          gmailFlash={gmailFlash}
        />
      ) : null}
      {tab === "history" ? <HistoryPanel items={history} /> : null}
      {tab === "team" ? (
        <CommunicationsHub
          roleLabel={roleLabel}
          currentUserId={currentUserId}
          currentUserName={currentUserName}
          channels={channels}
          messages={messages}
          teammates={teammates}
          mailAccounts={mailAccounts}
          setupNeeded={setupNeeded}
          embedded
        />
      ) : null}
    </div>
  );
}
