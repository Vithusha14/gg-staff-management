"use client";

import { useState } from "react";

export function ChatEditPanel({
  initial,
  onSave,
  onCancel,
}: {
  initial: string;
  onSave: (value: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <div className="mt-2 w-full max-w-md space-y-2 rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-2">
      <textarea
        value={value}
        rows={2}
        maxLength={4000}
        aria-label="Edit message"
        onChange={(event) => setValue(event.target.value)}
        className="w-full resize-none rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-2 py-1.5 text-sm outline-none"
      />
      <div className="flex flex-wrap gap-2 text-xs font-semibold">
        <button type="button" className="text-[var(--accent)]" onClick={() => onSave(value)}>Save</button>
        <button type="button" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
