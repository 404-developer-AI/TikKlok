/**
 * Payroll export: one month of approved hours per employee, as the social
 * secretariat's `RegisterTime` XML or as a PDF overview.
 *
 * Per planned working day: a line per leave counter (its payroll code) and
 * `0000` for the rest of the planned time. Overtime and short time only go to
 * the recuperation counter; work outside the planning is not exported. A
 * public holiday on a planned weekday is exported as `0450` with that day's
 * planned hours.
 */

/** Organization-wide numbers of the payroll export (Settings → Payroll export). */
export interface PayrollExportSettings {
  officeCode: string;
  functionalNumber: string;
  costCenterType: string;
}

export const DEFAULT_PAYROLL_EXPORT: PayrollExportSettings = { officeCode: "", functionalNumber: "", costCenterType: "COSTCENTER" };

export const PAYROLL_CODES = {
  worked: "0000",
  publicHoliday: "0450",
} as const;

export type PayrollFormat = "xml" | "pdf";

/** One employee in the export screen for a month. */
export interface PayrollEmployeeDto {
  employeeId: string;
  displayName: string;
  department: string;
  internalNumber: string;
  /** Days of the month that need approval (planned, worked or with leave). */
  days: number;
  approvedDays: number;
  /** Why this employee cannot be exported yet (messages); empty when ready. */
  problems: string[];
}

export interface PayrollOverviewDto {
  month: string;
  /** Message when the organization numbers are missing, else null. */
  settingsProblem: string | null;
  employees: PayrollEmployeeDto[];
}

/** Returned with a 409 when an export is refused. */
export interface PayrollProblemDto {
  employeeId: string | null;
  name: string;
  message: string;
}

export const PAYROLL_LIMITS = {
  employees: 500,
  numberLength: 10,
} as const;
