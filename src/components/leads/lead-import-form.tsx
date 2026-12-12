"use client";

import { useActionState, useState, type ChangeEvent } from "react";
import Link from "next/link";
import { importLeadsAction } from "@/app/staff-actions";
import { parseCsv } from "@/lib/leads/csv";
import type { LeadActionState } from "@/lib/leads/types";

const initialState: LeadActionState = {};

export function LeadImportForm() {
  const [state, action, pending] = useActionState(importLeadsAction, initialState);
  const [preview, setPreview] = useState<string[][] | null>(null);
  const [previewError, setPreviewError] = useState("");

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    setPreview(null);
    setPreviewError("");
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setPreviewError("This file exceeds the 5 MB limit.");
      return;
    }
    const rows = parseCsv((await file.text()).replace(/^\uFEFF/, ""));
    if (!rows || rows.length < 2 || rows.length > 1001) {
      setPreviewError("Could not preview this CSV. Check its quoting and ensure it contains 1 to 1,000 data rows.");
      return;
    }
    const headers = rows[0].map((header) => header.trim().toLowerCase());
    const allowed = ["student_name", "student_email", "student_phone", "course_interest", "source", "status", "notes"];
    if (new Set(headers).size !== headers.length || headers.some((header) => !allowed.includes(header)) || !headers.includes("student_name")) {
      setPreviewError("The CSV must have unique supported headers and include student_name.");
      return;
    }
    if (rows.slice(1).some((row) => row.length !== headers.length)) {
      setPreviewError("One or more rows have a different number of values than the header.");
      return;
    }
    setPreview(rows);
  }

  return (
    <form action={action} encType="multipart/form-data" className="space-y-3">
      <div>
        <h2 className="text-lg font-bold text-[var(--text-primary)]">Import leads</h2>
        <p className="mt-1 text-xs text-[var(--text-muted)]">Upload and review a CSV before importing. Excel files are not supported by the current import workflow.</p>
      </div>
      <label className="block text-xs font-semibold text-[var(--text-secondary)]">
        Import CSV (up to 1,000 leads, 5 MB)
        <input
          type="file"
          name="file"
          accept=".csv,text/csv"
          required
          onChange={handleFileChange}
          className="mt-2 block w-full text-sm text-[var(--text-secondary)] file:mr-3 file:rounded-lg file:border-0 file:bg-[#1a2746] file:px-3 file:py-2 file:font-semibold file:text-[#aebeff] hover:file:bg-[#25365b]"
        />
      </label>
      <p className="text-xs text-slate-500">
        Headers: student_name, student_email, student_phone, course_interest, source, status, notes. Automatic assignment runs only when enabled and a counselor is eligible.
      </p>
      <Link href="/api/leads/template.csv" prefetch={false} className="mt-2 inline-flex text-xs font-semibold text-sky-800 hover:underline">
        Download CSV template
      </Link>
      {previewError ? <p role="alert" className="text-xs text-red-300">{previewError}</p> : null}
      {preview ? (
        <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] p-3">
          <p className="mb-2 text-xs font-semibold text-[var(--text-primary)]">Preview · {preview.length - 1} leads</p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[11px] text-[var(--text-secondary)]">
              <thead><tr>{preview[0].map((header) => <th key={header} className="px-2 py-1 font-semibold">{header}</th>)}</tr></thead>
              <tbody>
                {preview.slice(1, 4).map((row, index) => (
                  <tr key={index} className="border-t border-[var(--border)]">
                    {row.map((cell, cellIndex) => <td key={cellIndex} className="max-w-40 truncate px-2 py-1">{cell || "-"}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[10px] text-slate-500">The server validates every row and duplicate contact before saving.</p>
        </div>
      ) : null}
      {state.message ? <p role={state.status === "success" ? "status" : "alert"} className={`text-sm ${state.status === "success" ? "text-emerald-300" : "text-red-300"}`}>{state.message}</p> : null}
      <button type="submit" disabled={pending || !preview} className="rounded-lg bg-[#6179ff] px-4 py-2 text-sm font-bold text-white disabled:opacity-60">
        {pending ? "Importing..." : "Import leads"}
      </button>
    </form>
  );
}
