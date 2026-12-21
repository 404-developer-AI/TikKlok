import { PERMISSIONS, type PermissionKey } from "./permissions.js";

/**
 * Built-in roles. Defined in code, written to the database on every start,
 * shown read-only in the UI (copy to customize).
 *
 * Every function stays a separate permission, so an organization can build
 * any custom role (for example "Employer without audit log") from checkboxes.
 */
export interface BuiltInRoleDef {
  key: "admin" | "employer" | "hr" | "employee";
  name: string;
  description: string;
  permissions: readonly PermissionKey[];
}

const ALL = PERMISSIONS.map((p) => p.key);

export const BUILT_IN_ROLES: readonly BuiltInRoleDef[] = [
  {
    key: "admin",
    name: "Admin",
    description: "Every permission, including settings and roles.",
    permissions: ALL,
  },
  {
    key: "employer",
    name: "Employer",
    description: "Runs the company: sees all employees and approves their requests.",
    permissions: [
      "employees.view",
      "employees.documents.view",
      "equipment.view",
      "planning.view",
      "time.view",
      "time.approve",
      "leave.view",
      "leave.approve",
      "leave.edit",
      "users.view",
      "audit.view",
    ],
  },
  {
    key: "hr",
    name: "HR",
    description: "Handles personnel administration for all employees.",
    permissions: [
      "employees.view",
      "employees.edit",
      "employees.sensitive",
      "employees.import",
      "employees.counters",
      "employees.accruals",
      "employees.calendar",
      "employees.calendar.holidays",
      "payroll.export",
      "employees.documents.view",
      "employees.documents.manage",
      "equipment.view",
      "equipment.manage",
      "equipment.types",
      "planning.view",
      "planning.manage",
      "time.view",
      "time.edit",
      "time.approve",
      "leave.view",
      "leave.approve",
      "leave.edit",
      "users.view",
      "users.manage",
    ],
  },
  {
    key: "employee",
    name: "Employee",
    description: "Own time clock, own leave requests and own profile.",
    permissions: ["time.clock", "leave.request"],
  },
];

export type BuiltInRoleKey = BuiltInRoleDef["key"];
