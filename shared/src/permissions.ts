/**
 * Permission catalog: the single source of truth for every permission.
 * See docs/ROLES-PERMISSIONS.md.
 *
 * Rules:
 * - A `key` is stored in the database. Never rename or reuse it once released.
 * - A new permission is off in every custom role until an admin turns it on.
 * - Keys follow `<area>.<action>`.
 */
export interface PermissionDef {
  key: string;
  group: string;
  label: string;
  description: string;
  requires: readonly string[];
}

export const PERMISSIONS = [
  {
    key: "employees.view",
    group: "Employees",
    label: "View employees",
    description: "The employee list, personal and administrative data (without sensitive fields) and counters.",
    requires: [],
  },
  {
    key: "employees.edit",
    group: "Employees",
    label: "Edit employees",
    description: "Change personal and administrative data.",
    requires: ["employees.view"],
  },
  {
    key: "employees.sensitive",
    group: "Employees",
    label: "Sensitive data",
    description: "See and change national register number, identity card number and bank account.",
    requires: ["employees.view"],
  },
  {
    key: "employees.import",
    group: "Employees",
    label: "Import employees",
    description: "Import people from Microsoft Entra ID. Imported people get access with the roles you choose.",
    requires: ["employees.view"],
  },
  {
    key: "employees.counters",
    group: "Employees",
    label: "Manage counters",
    description: "Add and change leave and hour counters of an employee.",
    requires: ["employees.view"],
  },
  {
    key: "employees.documents.view",
    group: "Employees",
    label: "View documents",
    description: "See and download the documents of an employee.",
    requires: ["employees.view"],
  },
  {
    key: "employees.documents.manage",
    group: "Employees",
    label: "Manage documents",
    description: "Upload and delete documents of an employee.",
    requires: ["employees.documents.view"],
  },
  {
    key: "users.view",
    group: "Administration",
    label: "View users",
    description: "The user list and the roles of each user.",
    requires: [],
  },
  {
    key: "users.manage",
    group: "Administration",
    label: "Manage users",
    description: "Give users roles and turn their access on or off.",
    requires: ["users.view"],
  },
  {
    key: "roles.manage",
    group: "Administration",
    label: "Manage roles",
    description: "Create, change and delete custom roles.",
    requires: [],
  },
  {
    key: "audit.view",
    group: "Administration",
    label: "View audit log",
    description: "Who did what and when.",
    requires: [],
  },
  {
    key: "settings.manage",
    group: "Administration",
    label: "Manage settings",
    description: "Organization details and sign-in with Microsoft Entra ID.",
    requires: [],
  },
] as const satisfies readonly PermissionDef[];

export type PermissionKey = (typeof PERMISSIONS)[number]["key"];

export const PERMISSION_KEYS: ReadonlySet<string> = new Set(PERMISSIONS.map((p) => p.key));

export function isPermissionKey(key: string): key is PermissionKey {
  return PERMISSION_KEYS.has(key);
}

/** Returns the keys in `selected` whose `requires` are not all in `selected`. */
export function missingRequirements(selected: Iterable<string>): string[] {
  const set = new Set(selected);
  const broken: string[] = [];
  for (const p of PERMISSIONS) {
    if (set.has(p.key) && p.requires.some((r) => !set.has(r))) broken.push(p.key);
  }
  return broken;
}
