"use client";

import { FileDown } from "lucide-react";

export function RedFlagsExportButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex items-center gap-2 rounded-lg bg-indigo-500 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-400"
    >
      <FileDown aria-hidden="true" className="size-4" />
      Export PDF
    </button>
  );
}