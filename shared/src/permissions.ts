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
    label: "Set counter start balances",
    description: "Set the start balance of an employee's counters at the beginning of the year.",
    requires: ["employees.view"],
  },
  {
    key: "employees.accruals",
    group: "Employees",
    label: "Manage automatic counter increases",
    description: "Set rules that add to a counter of employees every month (for example one ADV day on paid compensatory rest), follow them and undo a month.",
    requires: ["employees.view"],
  },
  {
    key: "employees.calendar",
    group: "Employees",
    label: "Link a Microsoft 365 calendar",
    description: "Choose the calendar of an employee that leave requests and public holidays are written to.",
    requires: ["employees.view"],
  },
  {
    key: "employees.calendar.holidays",
    group: "Employees",
    label: "Sync public holidays to calendars",
    description: "See the public holidays on working days that are not in employees' calendars yet, and add them.",
    requires: ["employees.view"],
  },
  {
    key: "payroll.export",
    group: "Employees",
    label: "Export hours for payroll",
    description: "Export the approved hours of a month for the employees you pick, as the payroll XML or as a PDF.",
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
    key: "equipment.view",
    group: "Employees",
    label: "View equipment",
    description: "The equipment an employee has in use or gave back, with its files.",
    requires: ["employees.view"],
  },
  {
    key: "equipment.manage",
    group: "Employees",
    label: "Manage equipment",
    description: "Hand out, change and take back equipment of an employee, and upload its files such as invoices.",
    requires: ["equipment.view"],
  },
  {
    key: "equipment.types",
    group: "Administration",
    label: "Manage equipment types",
    description: "Create equipment types (car, phone, ...) and choose their fields.",
    requires: ["equipment.view"],
  },
  {
    key: "planning.view",
    group: "Planning",
    label: "View planning",
    description: "Work schedule templates, public holiday templates and which employees follow them.",
    requires: ["employees.view"],
  },
  {
    key: "planning.manage",
    group: "Planning",
    label: "Manage planning",
    description: "Create and change schedule and holiday templates, fetch public holidays and link templates to employees.",
    requires: ["planning.view"],
  },
  {
    key: "time.clock",
    group: "Time",
    label: "Use the time clock",
    description: "Clock in and out, see your own hours and correct your own calculated start and end times.",
    requires: [],
  },
  {
    key: "time.view",
    group: "Time",
    label: "View hours",
    description: "The monthly hours of every employee: planning, clock times and calculated times.",
    requires: ["employees.view"],
  },
  {
    key: "time.edit",
    group: "Time",
    label: "Correct hours",
    description: "Correct the calculated start, end and break of any employee before approval.",
    requires: ["time.view"],
  },
  {
    key: "time.approve",
    group: "Time",
    label: "Approve hours",
    description: "Approve days or a whole month of an employee, and reopen approved days.",
    requires: ["time.view"],
  },
  {
    key: "leave.request",
    group: "Leave",
    label: "Request leave",
    description: "Request leave on your own counters, see your own counters and requests, and ask to cancel approved leave.",
    requires: [],
  },
  {
    key: "leave.view",
    group: "Leave",
    label: "View leave",
    description: "The leave requests of every employee.",
    requires: ["employees.view"],
  },
  {
    key: "leave.approve",
    group: "Leave",
    label: "Approve leave",
    description: "Approve or refuse leave requests and cancellations of other employees.",
    requires: ["leave.view"],
  },
  {
    key: "leave.edit",
    group: "Leave",
    label: "Change leave on a day",
    description: "Add, change or remove leave on a day of another employee in the hours, for example sickness.",
    requires: ["leave.view", "time.view"],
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
    key: "security.view",
    group: "Administration",
    label: "View IP blocking",
    description: "Suspicious IP addresses the server noticed, and the list of blocked and allowed addresses.",
    requires: [],
  },
  {
    key: "security.manage",
    group: "Administration",
    label: "Manage IP blocking",
    description: "Block, allow or dismiss suspicious IP addresses, add and remove rules, and change the detection settings.",
    requires: ["security.view"],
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
