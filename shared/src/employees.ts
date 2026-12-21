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
  id: string;
  name: string;
  unit: CounterUnit;
  periodStart: string;
  periodEnd: string;
  openingBalance: number;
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
