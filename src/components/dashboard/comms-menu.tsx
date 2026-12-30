import Link from "next/link";
import { Mail, MessageSquare, MessagesSquare } from "lucide-react";
import type { AuthenticatedProfile } from "@/lib/auth/types";
import { commonModulePaths, emailPath } from "@/lib/positions/paths";

export function CommsMenu({ profile }: { profile: AuthenticatedProfile }) {
  const items =
    profile.role === "student"
      ? [{ label: "GG Connect", href: "/workspace/team-chat", icon: MessagesSquare }]
      : [
          { label: "Mail", href: emailPath(profile), icon: Mail },
          { label: "Communication", href: commonModulePaths(profile).communications, icon: MessageSquare },
          { label: "GG Connect", href: "/workspace/team-chat", icon: MessagesSquare },
        ];

  return (
    <details className="group relative">
      <summary
        aria-label="Mail, Communication, and GG Connect"
        title="Mail, Communication, and GG Connect"
        className="flex size-9 cursor-pointer list-none items-center justify-center rounded-full border border-[var(--border)] bg-[var(--bg-card)] text-[var(--text-secondary)] transition hover:border-[var(--accent)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
      >
        <MessagesSquare className="size-4" aria-hidden />
      </summary>
      <div className="absolute right-0 z-30 mt-2 w-52 rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-2 shadow-xl">
        {items.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
          >
            <item.icon className="size-4 text-[var(--accent)]" aria-hidden />
            {item.label}
          </Link>
        ))}
      </div>
    </details>
  );
}
