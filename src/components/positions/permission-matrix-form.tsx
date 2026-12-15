"use client";

import { useMemo, useState, useTransition } from "react";
import { updatePositionPermissionAction } from "@/app/position-actions";
import {
  PERMISSION_MODULE_KEYS,
  POSITION_CATALOG,
  type PositionCode,
} from "@/lib/positions/catalog";
import type { PositionPermissionRow } from "@/lib/positions/types";

const ACTIONS = [
  ["can_view", "View"],
  ["can_create", "Create"],
  ["can_edit", "Edit"],
  ["can_delete", "Delete"],
  ["can_approve", "Approve"],
  ["can_export", "Export"],
  ["can_manage", "Manage"],
] as const;

type FlagKey = (typeof ACTIONS)[number][0];

export function PermissionMatrixForm({
  initialRows,
  loadError,
}: {
  initialRows: PositionPermissionRow[];
  loadError: string | null;
}) {
  const [positionCode, setPositionCode] = useState<PositionCode>("coo");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const rowsForPosition = useMemo(() => {
    const map = new Map<string, PositionPermissionRow>();
    for (const row of initialRows) {
      if (row.position_code === positionCode) {
        map.set(row.module_key, row);
      }
    }
    return PERMISSION_MODULE_KEYS.map((moduleKey) => {
      const existing = map.get(moduleKey);
      return (
        existing ?? {
          position_code: positionCode,
          module_key: moduleKey,
          can_view: false,
          can_create: false,
          can_edit: false,
          can_delete: false,
          can_approve: false,
          can_export: false,
          can_manage: false,
        }
      );
    });
  }, [initialRows, positionCode]);

  function saveRow(row: PositionPermissionRow, patch: Partial<Record<FlagKey, boolean>>) {
    const next = { ...row, ...patch };
    const fd = new FormData();
    fd.set("position_code", positionCode);
    fd.set("module_key", next.module_key);
    for (const [key] of ACTIONS) {
      fd.set(key, String(Boolean(next[key])));
    }
    startTransition(async () => {
      const result = await updatePositionPermissionAction({}, fd);
      setMessage(result.message ?? null);
    });
  }

  return (
    <div className="space-y-4">
      {loadError ? (
        <p
          role="alert"
          className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm"
        >
          Could not load permissions from the database ({loadError}). Apply the Phase 1
          migration, then refresh. You can still review module keys below.
        </p>
      ) : null}

      <label className="block max-w-md text-sm">
        <span className="mb-1.5 block font-semibold text-[var(--text-secondary)]">
          Position
        </span>
        <select
          value={positionCode}
          onChange={(e) => setPositionCode(e.target.value as PositionCode)}
          className="h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-3 text-sm font-medium outline-none focus:border-sky-500"
        >
          {POSITION_CATALOG.filter((p) => p.code !== "founder_ceo").map((p) => (
            <option key={p.code} value={p.code}>
              {p.name}
            </option>
          ))}
        </select>
      </label>

      <p className="text-xs text-[var(--text-muted)]">
        Founder &amp; CEO (Admin role) always has full access in application checks — matrix
        edits here apply to the other eleven positions.
      </p>

      {message ? (
        <p className="text-sm font-medium text-sky-700 dark:text-sky-300">{message}</p>
      ) : null}

      <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--bg-card)]">
        <table className="w-full min-w-[52rem] text-left text-sm">
          <thead>
            <tr className="border-b border-[var(--border)] text-[11px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
              <th className="px-3 py-3">Module</th>
              {ACTIONS.map(([, label]) => (
                <th key={label} className="px-2 py-3 text-center">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rowsForPosition.map((row) => (
              <tr key={row.module_key} className="border-b border-[var(--border)]">
                <td className="px-3 py-2.5 font-mono text-xs text-[var(--text-primary)]">
                  {row.module_key}
                </td>
                {ACTIONS.map(([key]) => (
                  <td key={key} className="px-2 py-2.5 text-center">
                    <input
                      type="checkbox"
                      checked={Boolean(row[key])}
                      disabled={pending || Boolean(loadError)}
                      onChange={(e) => saveRow(row, { [key]: e.target.checked })}
                      className="size-4 accent-sky-600"
                      aria-label={`${row.module_key} ${key}`}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
