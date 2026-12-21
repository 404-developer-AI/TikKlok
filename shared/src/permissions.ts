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
    description: "Add users, give them roles and turn their access on or off.",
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
