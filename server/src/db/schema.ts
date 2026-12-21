import { sql } from "drizzle-orm";
import {
  bigint,
  bigserial,
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    displayName: text("display_name").notNull(),
    /** Only for local accounts (the first admin, break-glass). Entra users have none. */
    passwordHash: text("password_hash"),
    entraTenantId: text("entra_tenant_id"),
    entraObjectId: text("entra_object_id"),
    isActive: boolean("is_active").notNull().default(true),
    /** Language of the user interface (`UiLanguage`), chosen by the user on the profile page. */
    uiLanguage: text("ui_language").notNull().default("en"),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("users_email_lower_uq").on(sql`lower(${t.email})`),
    uniqueIndex("users_entra_uq").on(t.entraTenantId, t.entraObjectId),
  ],
);

export const roles = pgTable("roles", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  description: text("description").notNull().default(""),
  /** Set for built-in roles (admin, employer, hr, employee); null for custom roles. */
  builtInKey: text("built_in_key").unique(),
  createdAt: createdAt(),
});

export const rolePermissions = pgTable(
  "role_permissions",
  {
    roleId: uuid("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
    permission: text("permission").notNull(),
  },
  (t) => [primaryKey({ columns: [t.roleId, t.permission] })],
);

export const userRoles = pgTable(
  "user_roles",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    roleId: uuid("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.roleId] })],
);

export const groups = pgTable("groups", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  description: text("description").notNull().default(""),
  createdAt: createdAt(),
});

export const groupMembers = pgTable(
  "group_members",
  {
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.groupId, t.userId] })],
);

export const groupRoles = pgTable(
  "group_roles",
  {
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    roleId: uuid("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.groupId, t.roleId] })],
);

export const sessions = pgTable(
  "sessions",
  {
    /** sha256 of the cookie token; the token itself is never stored. */
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    authMethod: text("auth_method").notNull(),
    createdAt: createdAt(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ip: text("ip"),
    userAgent: text("user_agent"),
  },
  (t) => [index("sessions_user_idx").on(t.userId), index("sessions_expires_idx").on(t.expiresAt)],
);

/** App settings managed in the UI. Secret values are stored encrypted (see lib/crypto.ts). */
export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: updatedAt(),
  updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
});

export const auditLog = pgTable(
  "audit_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    targetType: text("target_type"),
    targetId: text("target_id"),
    details: jsonb("details"),
    ip: text("ip"),
  },
  (t) => [
    index("audit_log_at_idx").on(t.at),
    // "Has this IP ever signed in?" for IP blocking. Keep the list in step with
    // LOGIN_SUCCESS_ACTIONS in security/ip-blocking.ts.
    index("audit_log_login_ip_idx").on(t.ip).where(sql`${t.action} IN ('auth.login', 'setup.completed')`),
  ],
);

// ---------------------------------------------------------------------------
// Employees
// ---------------------------------------------------------------------------

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

/**
 * HR data of an employee. Every employee is a user (imported from Entra ID).
 * Columns ending in `_enc` are encrypted with lib/crypto.ts.
 */
export const employees = pgTable("employees", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "restrict" }),

  // Personal data
  firstName: text("first_name").notNull().default(""),
  lastName: text("last_name").notNull().default(""),
  mobilePhone: text("mobile_phone").notNull().default(""),
  privateEmail: text("private_email").notNull().default(""),
  street: text("street").notNull().default(""),
  houseNumber: text("house_number").notNull().default(""),
  postalCode: text("postal_code").notNull().default(""),
  city: text("city").notNull().default(""),
  country: text("country").notNull().default(""),
  emergencyContactName: text("emergency_contact_name").notNull().default(""),
  emergencyContactPhone: text("emergency_contact_phone").notNull().default(""),
  internalComment: text("internal_comment").notNull().default(""),

  // Administrative data
  employeeNumber: text("employee_number").notNull().default(""),
  /** Payroll export (`ContractLogicalKey`): internal number and contract number at the social secretariat. */
  payrollInternalNumber: text("payroll_internal_number").notNull().default(""),
  payrollContractNumber: text("payroll_contract_number").notNull().default("1"),
  employmentType: text("employment_type").notNull().default(""),
  jobTitle: text("job_title").notNull().default(""),
  department: text("department").notNull().default(""),
  startDate: date("start_date"),
  endDate: date("end_date"),
  weeklyHours: numeric("weekly_hours", { precision: 5, scale: 2, mode: "number" }),
  language: text("language").notNull().default(""),
  nationality: text("nationality").notNull().default(""),
  gender: text("gender").notNull().default(""),
  birthDate: date("birth_date"),
  birthPlace: text("birth_place").notNull().default(""),
  idCardExpiry: date("id_card_expiry"),
  maritalStatus: text("marital_status").notNull().default(""),
  bic: text("bic").notNull().default(""),

  // Sensitive (encrypted)
  nationalNumberEnc: text("national_number_enc"),
  idCardNumberEnc: text("id_card_number_enc"),
  ibanEnc: text("iban_enc"),

  // Microsoft 365 calendar that leave and public holidays are written to (null = none)
  calendarId: text("calendar_id"),
  calendarName: text("calendar_name").notNull().default(""),

  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/**
 * Start balance of a counter per employee and calendar year. The counters
 * themselves are fixed (`COUNTER_TYPES` in shared); a missing row means 0.
 */
export const employeeCounters = pgTable(
  "employee_counters",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    counterType: text("counter_type").notNull(),
    year: integer("year").notNull(),
    openingBalance: numeric("opening_balance", { precision: 8, scale: 2, mode: "number" }).notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("employee_counters_employee_type_year_idx").on(t.employeeId, t.counterType, t.year)],
);

/** Documents are stored in the database so they are part of every backup. */
export const employeeDocuments = pgTable(
  "employee_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    fileName: text("file_name").notNull(),
    category: text("category").notNull().default(""),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    content: bytea("content").notNull(),
    uploadedBy: uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("employee_documents_employee_idx").on(t.employeeId)],
);

/** Kinds of equipment (car, phone, ...) with the fields an admin chose for them. */
export const equipmentTypes = pgTable("equipment_types", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  icon: text("icon").notNull().default("inventory_2"),
  /** `EquipmentField[]` from shared/src/equipment.ts. */
  fields: jsonb("fields").notNull().default([]),
  active: boolean("active").notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** An item of equipment an employee has (or had) in use. */
export const employeeEquipment = pgTable(
  "employee_equipment",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    typeId: uuid("type_id")
      .notNull()
      .references(() => equipmentTypes.id, { onDelete: "restrict" }),
    /** Field id -> value (string, number or null). Files are in `employee_equipment_files`. */
    values: jsonb("values").notNull().default({}),
    handedOutOn: date("handed_out_on"),
    returnedOn: date("returned_on"),
    notes: text("notes").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("employee_equipment_employee_idx").on(t.employeeId), index("employee_equipment_type_idx").on(t.typeId)],
);

/** Files of a "files" field of an equipment item (invoices, photos, ...). Stored in the database like documents. */
export const employeeEquipmentFiles = pgTable(
  "employee_equipment_files",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    itemId: uuid("item_id")
      .notNull()
      .references(() => employeeEquipment.id, { onDelete: "cascade" }),
    fieldId: text("field_id").notNull(),
    fileName: text("file_name").notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    content: bytea("content").notNull(),
    uploadedBy: uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("employee_equipment_files_item_idx").on(t.itemId)],
);

// ---------------------------------------------------------------------------
// IP blocking (see docs/ARCHITECTURE.md, "IP blocking")
// ---------------------------------------------------------------------------

/** Suspicious behaviour of one IP, for an admin to decide on. At most one open proposal per IP. */
export const securityIpProposals = pgTable(
  "security_ip_proposals",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    ip: text("ip").notNull(),
    status: text("status").notNull().default("open"),
    autoBlocked: boolean("auto_blocked").notNull().default(false),
    reasons: text("reasons").array().notNull().default(sql`'{}'::text[]`),
    /** Counts per signal and sample paths; never a typed user name or password. */
    evidence: jsonb("evidence").notNull().default({}),
    knownLogin: boolean("known_login").notNull().default(false),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decidedBy: uuid("decided_by").references(() => users.id, { onDelete: "set null" }),
  },
  (t) => [
    uniqueIndex("security_ip_proposals_open_ip").on(t.ip).where(sql`${t.status} = 'open'`),
    check("security_ip_proposals_status", sql`${t.status} IN ('open', 'blocked', 'whitelisted', 'dismissed')`),
  ],
);

/** Blocked and allowed IPs. Enforced from an in-memory copy, reloaded every minute. */
export const securityIpRules = pgTable(
  "security_ip_rules",
  {
    ip: text("ip").primaryKey(),
    kind: text("kind").notNull(),
    source: text("source").notNull(),
    reason: text("reason"),
    proposalId: bigint("proposal_id", { mode: "number" }).references(() => securityIpProposals.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    /** null for an automatic block. */
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    /** null = permanent. */
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    hitCount: bigint("hit_count", { mode: "number" }).notNull().default(0),
    lastHitAt: timestamp("last_hit_at", { withTimezone: true }),
  },
  (t) => [
    check("security_ip_rules_kind", sql`${t.kind} IN ('block', 'whitelist')`),
    check("security_ip_rules_source", sql`${t.source} IN ('auto', 'admin')`),
  ],
);

// ---------------------------------------------------------------------------
// Planning and time clock (see docs/ARCHITECTURE.md, "Planning and time clock")
// ---------------------------------------------------------------------------

/** A work week: weekday (1-7) -> time blocks ("HH:MM"); gaps between blocks are breaks. */
export const scheduleTemplates = pgTable("schedule_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  week: jsonb("week").notNull(),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Public holidays of one year: [{ date: "YYYY-MM-DD", name }]. */
export const holidayTemplates = pgTable("holiday_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  year: integer("year").notNull(),
  holidays: jsonb("holidays").notNull().default([]),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Which schedule template an employee follows, from a date (periods do not overlap). */
export const employeeSchedules = pgTable(
  "employee_schedules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    templateId: uuid("template_id")
      .notNull()
      .references(() => scheduleTemplates.id, { onDelete: "restrict" }),
    validFrom: date("valid_from").notNull(),
    /** Inclusive; null = open-ended. */
    validTo: date("valid_to"),
    createdAt: createdAt(),
  },
  (t) => [index("employee_schedules_employee_idx").on(t.employeeId, t.validFrom)],
);

/** Holiday templates that apply to an employee (one per year). */
export const employeeHolidayTemplates = pgTable(
  "employee_holiday_templates",
  {
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    templateId: uuid("template_id")
      .notNull()
      .references(() => holidayTemplates.id, { onDelete: "restrict" }),
    year: integer("year").notNull(),
  },
  (t) => [primaryKey({ columns: [t.employeeId, t.year] }), index("employee_holiday_templates_template_idx").on(t.templateId)],
);

/** Clock-ins and clock-outs, as they happened. Never changed; corrections go in `time_days`. */
export const timePunches = pgTable(
  "time_punches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    at: timestamp("at", { withTimezone: true }).notNull(),
    kind: text("kind").notNull(),
    /** Set by the automatic clock-out, not by the employee. */
    auto: boolean("auto").notNull().default(false),
    ip: text("ip"),
    createdAt: createdAt(),
  },
  (t) => [
    index("time_punches_employee_at_idx").on(t.employeeId, t.at),
    check("time_punches_kind", sql`${t.kind} IN ('in', 'out')`),
  ],
);

/** Per employee and day: the corrected calculation times, the break and the approval. */
export const timeDays = pgTable(
  "time_days",
  {
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    date: date("date").notNull(),
    /** "HH:MM"; null = use the clock. */
    calcStart: text("calc_start"),
    calcEnd: text("calc_end"),
    /** null = the rule (planned break on a full day, otherwise none). */
    breakMinutes: integer("break_minutes"),
    breakSource: text("break_source"),
    note: text("note").notNull().default(""),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    approvedBy: uuid("approved_by").references(() => users.id, { onDelete: "set null" }),
    /**
     * Set on approval: the calculation start and end as they were then (after
     * the clock rules), so a later rule change never moves an approved day.
     * Cleared on reopen. Days approved before clock rules existed have none.
     */
    calcFrozen: boolean("calc_frozen").notNull().default(false),
    frozenStart: text("frozen_start"),
    frozenEnd: text("frozen_end"),
    updatedAt: updatedAt(),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
  },
  (t) => [primaryKey({ columns: [t.employeeId, t.date] })],
);

// ---------------------------------------------------------------------------
// Leave (see docs/ARCHITECTURE.md, "Leave")
// ---------------------------------------------------------------------------

/**
 * A leave request, or a request to cancel approved leave (`kind = 'cancel'`,
 * `cancels_id` = the approved request). Only an approved `take` request puts
 * rows in `leave_days`. Every status change is one guarded UPDATE.
 */
export const leaveRequests = pgTable(
  "leave_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    kind: text("kind").notNull().default("take"),
    cancelsId: uuid("cancels_id"),
    counterType: text("counter_type").notNull(),
    fromDate: date("from_date").notNull(),
    toDate: date("to_date").notNull(),
    portion: text("portion").notNull(),
    /** Half day: `am` or `pm` (null on requests from before 0.7). */
    halfPart: text("half_part"),
    /** Hours: the times asked for, "HH:MM" (null on requests from before 0.7). */
    startTime: text("start_time"),
    endTime: text("end_time"),
    /** `LeaveDayAmount[]`: what the request takes per date, computed from the planning (again at approval). */
    days: jsonb("days").notNull().default([]),
    comment: text("comment").notNull().default(""),
    status: text("status").notNull().default("pending"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decidedBy: uuid("decided_by").references(() => users.id, { onDelete: "set null" }),
    decisionNote: text("decision_note").notNull().default(""),
  },
  (t) => [
    index("leave_requests_employee_idx").on(t.employeeId, t.fromDate),
    index("leave_requests_pending_idx").on(t.createdAt).where(sql`${t.status} = 'pending'`),
    uniqueIndex("leave_requests_one_pending_cancel").on(t.cancelsId).where(sql`${t.kind} = 'cancel' AND ${t.status} = 'pending'`),
    check("leave_requests_kind", sql`${t.kind} IN ('take', 'cancel')`),
    check("leave_requests_portion", sql`${t.portion} IN ('full', 'half', 'hours')`),
    check("leave_requests_status", sql`${t.status} IN ('pending', 'approved', 'refused', 'withdrawn', 'cancelled')`),
    check("leave_requests_dates", sql`${t.toDate} >= ${t.fromDate}`),
    check("leave_requests_half_part", sql`${t.halfPart} IS NULL OR ${t.halfPart} IN ('am', 'pm')`),
  ],
);

/** Approved leave per day: what counts against the counter and on the timesheet. */
export const leaveDays = pgTable(
  "leave_days",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    date: date("date").notNull(),
    counterType: text("counter_type").notNull(),
    minutes: integer("minutes").notNull(),
    /** Part of the planned day (for counters kept in days). */
    days: numeric("days", { precision: 4, scale: 2, mode: "number" }).notNull(),
    /** null when entered in the day correction. */
    requestId: uuid("request_id").references(() => leaveRequests.id, { onDelete: "set null" }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    index("leave_days_employee_date_idx").on(t.employeeId, t.date),
    index("leave_days_request_idx").on(t.requestId),
    check("leave_days_minutes", sql`${t.minutes} > 0 AND ${t.minutes} <= 1440`),
  ],
);

/** Rules that add to a counter of employees every month (e.g. one ADV day). */
export const counterAccrualRules = pgTable("counter_accrual_rules", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  active: boolean("active").notNull().default(true),
  counterType: text("counter_type").notNull(),
  amount: numeric("amount", { precision: 8, scale: 2, mode: "number" }).notNull(),
  /** First month, "YYYY-MM". */
  fromMonth: text("from_month").notNull(),
  /** Day of the month the amount is released (1–28). */
  dayOfMonth: integer("day_of_month").notNull().default(1),
  /** At most this much per employee and calendar year; null = no maximum. */
  yearTotal: numeric("year_total", { precision: 8, scale: 2, mode: "number" }),
  scope: text("scope").notNull().default("all"),
  employeeIds: jsonb("employee_ids").$type<string[]>().notNull().default([]),
  /** Months ("YYYY-MM") that were undone; the job does not add them again. */
  skippedMonths: jsonb("skipped_months").$type<string[]>().notNull().default([]),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** One automatic increase: one employee, one rule, one month. */
export const counterAccruals = pgTable(
  "counter_accruals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    ruleId: uuid("rule_id")
      .notNull()
      .references(() => counterAccrualRules.id, { onDelete: "restrict" }),
    counterType: text("counter_type").notNull(),
    /** "YYYY-MM" */
    month: text("month").notNull(),
    year: integer("year").notNull(),
    amount: numeric("amount", { precision: 8, scale: 2, mode: "number" }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("counter_accruals_employee_rule_month_idx").on(t.employeeId, t.ruleId, t.month),
    index("counter_accruals_employee_year_idx").on(t.employeeId, t.year),
  ],
);

/**
 * Events TikKlok wrote to an employee's Microsoft 365 calendar: one per leave
 * request (kept in step with its status) and one per synced public holiday.
 */
export const calendarEvents = pgTable(
  "calendar_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    leaveRequestId: uuid("leave_request_id").references(() => leaveRequests.id, { onDelete: "cascade" }),
    /** Leave: the working day of the request this event is for (one event per day). */
    leaveDate: date("leave_date"),
    /** Leave: the times of the event, "HH:MM" (null = all day). */
    startTime: text("start_time"),
    endTime: text("end_time"),
    holidayDate: date("holiday_date"),
    holidayName: text("holiday_name").notNull().default(""),
    /** Mailbox (Entra object id or e-mail address) and calendar the event was made in. */
    mailbox: text("mailbox").notNull(),
    calendarId: text("calendar_id").notNull(),
    /** Graph event id; null while it could not be made yet. */
    eventId: text("event_id"),
    /** What the event shows: `pending`, `approved` or `holiday`. */
    state: text("state").notNull(),
    /** Message key of the last failure, empty when the last sync worked. */
    error: text("error").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("calendar_events_leave_day_uq").on(t.leaveRequestId, t.leaveDate),
    uniqueIndex("calendar_events_holiday_uq").on(t.employeeId, t.holidayDate),
    check("calendar_events_kind", sql`${t.kind} IN ('leave', 'holiday')`),
  ],
);
