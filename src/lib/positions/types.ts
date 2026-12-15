import { z } from "zod";
import { PERMISSION_MODULE_KEYS, POSITION_CODES } from "./catalog";

export const companyPositionSchema = z.object({
  code: z.enum(POSITION_CODES),
  name: z.string(),
  department: z.string(),
  reports_to_code: z.enum(POSITION_CODES).nullable(),
  default_system_role: z.enum(["admin", "hr_manager", "staff"]),
  description: z.string().nullable(),
  sort_order: z.number(),
  is_active: z.boolean(),
});

export type CompanyPositionRow = z.infer<typeof companyPositionSchema>;

export const positionPermissionSchema = z.object({
  position_code: z.enum(POSITION_CODES),
  module_key: z.string(),
  can_view: z.boolean(),
  can_create: z.boolean(),
  can_edit: z.boolean(),
  can_delete: z.boolean(),
  can_approve: z.boolean(),
  can_export: z.boolean(),
  can_manage: z.boolean(),
});

export type PositionPermissionRow = z.infer<typeof positionPermissionSchema>;

export type PositionPermissionFlags = {
  view: boolean;
  create: boolean;
  edit: boolean;
  delete: boolean;
  approve: boolean;
  export: boolean;
  manage: boolean;
};

export function emptyPermissionFlags(): PositionPermissionFlags {
  return {
    view: false,
    create: false,
    edit: false,
    delete: false,
    approve: false,
    export: false,
    manage: false,
  };
}

export function flagsFromRow(row: PositionPermissionRow): PositionPermissionFlags {
  return {
    view: row.can_view,
    create: row.can_create,
    edit: row.can_edit,
    delete: row.can_delete,
    approve: row.can_approve,
    export: row.can_export,
    manage: row.can_manage,
  };
}

export function isKnownModuleKey(key: string): key is (typeof PERMISSION_MODULE_KEYS)[number] {
  return (PERMISSION_MODULE_KEYS as readonly string[]).includes(key);
}
