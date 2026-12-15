import "server-only";

import { createClient } from "@/lib/supabase/server";
import {
  getPositionDefinition,
  isPositionCode,
  type PositionCode,
  type PermissionAction,
  type PermissionModuleKey,
} from "./catalog";
import {
  companyPositionSchema,
  emptyPermissionFlags,
  flagsFromRow,
  positionPermissionSchema,
  type PositionPermissionFlags,
  type PositionPermissionRow,
} from "./types";

export async function listCompanyPositions() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("company_positions")
    .select(
      "code, name, department, reports_to_code, default_system_role, description, sort_order, is_active",
    )
    .order("sort_order", { ascending: true });

  if (error) {
    return { rows: [] as ReturnType<typeof companyPositionSchema.parse>[], error: error.message };
  }

  const rows = (data ?? [])
    .map((row) => companyPositionSchema.safeParse(row))
    .filter((r) => r.success)
    .map((r) => r.data);

  return { rows, error: null as string | null };
}

export async function listPositionPermissions(positionCode?: PositionCode) {
  const supabase = await createClient();
  let query = supabase
    .from("position_permissions")
    .select(
      "position_code, module_key, can_view, can_create, can_edit, can_delete, can_approve, can_export, can_manage",
    )
    .order("module_key", { ascending: true });

  if (positionCode) {
    query = query.eq("position_code", positionCode);
  }

  const { data, error } = await query;
  if (error) {
    return { rows: [] as PositionPermissionRow[], error: error.message };
  }

  const rows = (data ?? [])
    .map((row) => positionPermissionSchema.safeParse(row))
    .filter((r) => r.success)
    .map((r) => r.data);

  return { rows, error: null as string | null };
}

export async function getPermissionsForPosition(
  positionCode: string | null | undefined,
): Promise<Record<string, PositionPermissionFlags>> {
  if (!isPositionCode(positionCode)) return {};
  const { rows } = await listPositionPermissions(positionCode);
  const map: Record<string, PositionPermissionFlags> = {};
  for (const row of rows) {
    map[row.module_key] = flagsFromRow(row);
  }
  return map;
}

/**
 * Admin system role always has full access.
 * Others are gated by position_permissions for the assigned position_code.
 */
export async function hasPositionPermission(args: {
  systemRole: string;
  positionCode: string | null | undefined;
  moduleKey: PermissionModuleKey | string;
  action: PermissionAction;
}): Promise<boolean> {
  if (args.systemRole === "admin") return true;

  const def = getPositionDefinition(args.positionCode);
  if (!def) return false;

  const perms = await getPermissionsForPosition(def.code);
  const flags = perms[args.moduleKey] ?? emptyPermissionFlags();
  return Boolean(flags[args.action]);
}
