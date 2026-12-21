/** Employee data shared by the API and the web client. */

export const EMPLOYMENT_TYPES = [
  { value: "permanent", label: "Permanent employee" },
  { value: "fixed_term", label: "Fixed-term employee" },
  { value: "student", label: "Student" },
  { value: "interim", label: "Temporary agency worker" },
  { value: "intern", label: "Intern" },
  { value: "self_employed", label: "Self-employed" },
  { value: "other", label: "Other" },
] as const;

export const LANGUAGES = [
  { value: "nl", label: "Dutch" },
  { value: "fr", label: "French" },
  { value: "de", label: "German" },
  { value: "en", label: "English" },
] as const;

export const GENDERS = [
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
  { value: "x", label: "X" },
] as const;

export const MARITAL_STATUSES = [
  { value: "single", label: "Single" },
  { value: "married", label: "Married" },
  { value: "cohabiting", label: "Legally cohabiting" },
  { value: "divorced", label: "Divorced" },
  { value: "widowed", label: "Widowed" },
] as const;

export const COUNTER_UNITS = [
  { value: "hours", label: "Hours" },
  { value: "days", label: "Days" },
] as const;

export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number]["value"];
export type CounterUnit = (typeof COUNTER_UNITS)[number]["value"];

/**
 * The counters every employee has, one per calendar year. The payroll code is
 * the salary code the social secretariat expects in the monthly payroll export
 * (`RegisterTime` XML, see docs/ARCHITECTURE.md). Only add a counter here once
 * its payroll code is confirmed; never change the `key` of a released counter.
 *
 * A counter with `countsAsWork` has no payroll code of its own: time taken
 * from it is exported as hours worked (`PAYROLL_CODES_WORKED.day`), as the
 * social secretariat's setup says ("counts as performance").
 */
export const COUNTER_TYPES = [
  { key: "statutory_holiday", label: "Statutory holiday", payrollCode: "0409", countsAsWork: false, unit: "hours" },
  { key: "carried_holiday_y1", label: "Carried-over statutory holiday after suspension (year −1)", payrollCode: "0498", countsAsWork: false, unit: "hours" },
  { key: "carried_holiday_y2", label: "Carried-over statutory holiday after suspension (year −2)", payrollCode: "0497", countsAsWork: false, unit: "hours" },
  { key: "paid_public_holiday", label: "Paid public holiday", payrollCode: "0450", countsAsWork: false, unit: "days" },
  { key: "paid_compensatory_rest", label: "Paid compensatory rest", payrollCode: "0430", countsAsWork: false, unit: "hours" },
  { key: "recuperation", label: "Recuperation", payrollCode: null, countsAsWork: true, unit: "hours" },
  { key: "short_leave", label: "Short leave (family events)", payrollCode: "0440", countsAsWork: false, unit: "hours" },
  { key: "family_leave", label: "Family leave", payrollCode: "0706", countsAsWork: false, unit: "hours" },
  { key: "paternity_leave", label: "Paternity leave (RIZIV)", payrollCode: "0708", countsAsWork: false, unit: "hours" },
  { key: "authorized_absence", label: "Authorized absence", payrollCode: "0640", countsAsWork: false, unit: "hours" },
  { key: "unauthorized_absence", label: "Unauthorized absence", payrollCode: "0641", countsAsWork: false, unit: "hours" },
  { key: "sickness", label: "Sickness", payrollCode: "99zz", countsAsWork: false, unit: "hours" },
  { key: "work_accident", label: "Work accident", payrollCode: "99ao", countsAsWork: false, unit: "hours" },
] as const satisfies readonly { key: string; label: string; payrollCode: string | null; countsAsWork: boolean; unit: CounterUnit }[];

export type CounterTypeKey = (typeof COUNTER_TYPES)[number]["key"];

/**
 * Dutch counter names. Kept here (not only in the web catalog) because the
 * server needs them too, for the leave e-mails.
 */
export const COUNTER_LABELS_NL: Record<CounterTypeKey, string> = {
  statutory_holiday: "Wettelijke vakantie",
  carried_holiday_y1: "Overgedragen wettelijke vakantie na schorsing (jaar −1)",
  carried_holiday_y2: "Overgedragen wettelijke vakantie na schorsing (jaar −2)",
  paid_public_holiday: "Betaalde feestdag",
  paid_compensatory_rest: "Betaalde inhaalrust",
  recuperation: "Recuperatie",
  short_leave: "Klein verlet",
  family_leave: "Familiaal verlof",
  paternity_leave: "Vaderschapsverlof (RIZIV)",
  authorized_absence: "Toegestane afwezigheid",
  unauthorized_absence: "Ongewettigde afwezigheid",
  sickness: "Ziekte",
  work_accident: "Arbeidsongeval",
};

/** Payroll codes for hours worked (no counter). */
export const PAYROLL_CODES_WORKED = {
  day: "0000",
  publicHoliday: "0015",
  saturday: "0009",
  sunday: "0012",
} as const;

export function labelOf(list: readonly { value: string; label: string }[], value: string | null | undefined): string {
  return list.find((i) => i.value === value)?.label ?? "—";
}

export interface EmployeeListItem {
  id: string;
  userId: string;
  displayName: string;
  email: string;
  jobTitle: string | null;
  department: string | null;
  employmentType: string | null;
  startDate: string | null;
  isActive: boolean;
}

export interface EmployeePersonal {
  firstName: string;
  lastName: string;
  mobilePhone: string;
  privateEmail: string;
  street: string;
  houseNumber: string;
  postalCode: string;
  city: string;
  country: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  internalComment: string;
}

export interface EmployeeAdministrative {
  employeeNumber: string;
  /** Payroll export: the employee's internal number at the social secretariat. */
  payrollInternalNumber: string;
  /** Payroll export: the contract number (usually 1). */
  payrollContractNumber: string;
  employmentType: string;
  jobTitle: string;
  department: string;
  startDate: string | null;
  endDate: string | null;
  weeklyHours: number | null;
  language: string;
  nationality: string;
  gender: string;
  birthDate: string | null;
  birthPlace: string;
  idCardExpiry: string | null;
  maritalStatus: string;
  bic: string;
}

/** Stored encrypted. Only returned to users with `employees.sensitive`. */
export interface EmployeeSensitive {
  nationalNumber: string;
  idCardNumber: string;
  iban: string;
}

export interface EmployeeDetail {
  id: string;
  userId: string;
  displayName: string;
  email: string;
  isActive: boolean;
  linkedToEntra: boolean;
  lastLoginAt: string | null;
  personal: EmployeePersonal;
  administrative: EmployeeAdministrative;
  /** null when the caller lacks `employees.sensitive`. */
  sensitive: EmployeeSensitive | null;
  /** Which sensitive fields hold a value (shown as "set" without the permission). */
  sensitiveSet: Record<keyof EmployeeSensitive, boolean>;
}

export interface CounterDto {
  type: CounterTypeKey;
  label: string;
  /** null for a counter that `countsAsWork`. */
  payrollCode: string | null;
  /** Time taken is exported as hours worked (`PAYROLL_CODES_WORKED.day`). */
  countsAsWork: boolean;
  unit: CounterUnit;
  year: number;
  /** Set by HR or an admin at the start of the year; 0 until then. */
  openingBalance: number;
  /**
   * Added automatically during the year: for the paid public holiday counter,
   * one day per public holiday on a day the employee does not work; for
   * recuperation, the difference (overtime minus short time) of the approved
   * days, in hours. Can be negative for recuperation.
   */
  earned: number;
  /** Paid public holiday only: the public holidays on a day off that make up `earned`. */
  earnedDays?: { date: string; name: string }[];
  /** Paid public holiday only: whether a holiday template is linked for this year. */
  holidaysLinked?: boolean;
  /** Added by automatic monthly increases this year (part of `remaining`, not of `earned`). */
  accrued: number;
  /** The months ("YYYY-MM") with an automatic increase this year. */
  accruedMonths: string[];
  /** Still to be released this year by active automatic increases (not part of `remaining`). */
  locked: number;
  /** The next automatic release this year: its date ("YYYY-MM-DD") and amount. */
  nextRelease: { date: string; amount: number } | null;
  /** Filled by the leave module (planned); 0 until then. */
  requested: number;
  approved: number;
  remaining: number;
}

export interface DocumentDto {
  id: string;
  fileName: string;
  category: string;
  sizeBytes: number;
  contentType: string;
  uploadedAt: string;
  uploadedBy: string | null;
}

export interface EntraUserDto {
  id: string;
  displayName: string;
  email: string;
  jobTitle: string | null;
  department: string | null;
  /** Already in TikKlok (linked by Entra object id or e-mail). */
  imported: boolean;
}

export interface ImportResult {
  imported: number;
  linked: number;
  skipped: { id: string; reason: string }[];
}

// --- Validation helpers ----------------------------------------------------

/** Belgian national register number: 11 digits, mod-97 check (also for births from 2000). */
export function isValidNationalNumber(input: string): boolean {
  const digits = input.replace(/\D/g, "");
  if (digits.length !== 11) return false;
  const base = digits.slice(0, 9);
  const check = Number(digits.slice(9));
  const before2000 = 97 - (Number(base) % 97);
  const after2000 = 97 - (Number(`2${base}`) % 97);
  return check === before2000 || check === after2000;
}

/** IBAN: country code, check digits, mod-97 = 1. */
export function isValidIban(input: string): boolean {
  const iban = input.replace(/\s+/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) return false;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  const numeric = rearranged.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let rest = 0;
  for (const ch of numeric) rest = (rest * 10 + Number(ch)) % 97;
  return rest === 1;
}

export function formatIban(input: string): string {
  return input
    .replace(/\s+/g, "")
    .toUpperCase()
    .replace(/(.{4})/g, "$1 ")
    .trim();
}

export function formatNationalNumber(input: string): string {
  const d = input.replace(/\D/g, "");
  if (d.length !== 11) return input;
  return `${d.slice(0, 2)}.${d.slice(2, 4)}.${d.slice(4, 6)}-${d.slice(6, 9)}.${d.slice(9)}`;
}
