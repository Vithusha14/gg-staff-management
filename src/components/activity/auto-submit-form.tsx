"use client";

import type { ReactNode } from "react";

/**
 * GET form that re-submits when a <select> or date <input> changes.
 * Text inputs submit on Enter, so typing never reloads the page mid-word.
 */
export function AutoSubmitForm({
  className,
  hidden = {},
  children,
}: {
  className?: string;
  hidden?: Record<string, string | undefined>;
  children: ReactNode;
}) {
  return (
    <form
      method="get"
      className={className}
      onChange={(event) => {
        const target = event.target as HTMLElement;
        if (target instanceof HTMLSelectElement || (target instanceof HTMLInputElement && target.type === "date")) {
          event.currentTarget.requestSubmit();
        }
      }}
    >
      {Object.entries(hidden).map(([name, value]) =>
        value ? <input key={name} type="hidden" name={name} value={value} /> : null,
      )}
      {children}
    </form>
  );
}
