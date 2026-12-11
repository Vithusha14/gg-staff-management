"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

export function DbRepairPanel({ sql }: { sql: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(sql);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 shadow-sm">
      <h2 className="text-base font-bold text-slate-900">Staff live DB repair</h2>
      <p className="mt-2 text-sm leading-6 text-slate-700">
        Live probe found missing grants / lead RPCs / pipeline columns. Paste this SQL in
        Supabase → SQL Editor → Run once. Then refresh the staff portal.
      </p>
      <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-slate-700">
        <li>Open Supabase project SQL Editor</li>
        <li>Paste the copied script</li>
        <li>Click Run</li>
        <li>Hard-refresh the app and retest Available status + Lead Centre save</li>
      </ol>
      <button
        type="button"
        onClick={() => void copy()}
        className="mt-4 inline-flex h-10 items-center gap-2 rounded-xl bg-sky-600 px-4 text-sm font-semibold text-white hover:bg-sky-500"
      >
        {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
        {copied ? "Copied" : "Copy repair SQL"}
      </button>
      <pre className="mt-4 max-h-64 overflow-auto rounded-xl border border-amber-200 bg-white p-3 text-[11px] leading-5 text-slate-700">
        {sql.slice(0, 2500)}
        {sql.length > 2500 ? "\n… (full script copied to clipboard)" : ""}
      </pre>
    </section>
  );
}
