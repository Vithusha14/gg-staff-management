import { Phone } from "lucide-react";

export function VoiceCallsPanel() {
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-6 shadow-sm">
      <div className="flex items-start gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-sky-700 text-white">
          <Phone className="size-5" aria-hidden />
        </span>
        <div>
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">Voice Calls</h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Prepared for future <strong className="text-[var(--text-primary)]">3CX</strong>{" "}
            integration. Softphone calling is not active yet — this panel does not place calls.
          </p>
        </div>
      </div>
      <ul className="mt-5 space-y-2 text-sm text-[var(--text-secondary)]">
        <li className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-4 py-3">
          Click-to-dial from Lead Centre will connect once 3CX credentials are configured.
        </li>
        <li className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-4 py-3">
          Call recordings and CDR sync will appear here after the PBX webhook is wired.
        </li>
        <li className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-4 py-3">
          Until then, log phone outcomes from Lead Centre → Phone Call Records.
        </li>
      </ul>
    </div>
  );
}
