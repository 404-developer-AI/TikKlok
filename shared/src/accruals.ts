/**
 * Automatic counter increases: a rule adds an amount to a counter of every
 * employee in its scope at the start of each month (for example one ADV day,
 * 8 hours, on paid compensatory rest). Each increase is stored per employee
 * and month, so HR can follow it and undo a month.
 */
import type { CounterTypeKey } from "./employees.js";

export type AccrualScope = "all" | "only" | "except";

export interface AccrualRuleDto {
  id: string;
  name: string;
  active: boolean;
  counterType: CounterTypeKey;
  /** Per month, in the counter's unit (hours or days). */
  amount: number;
  /** First month that gets the increase, "YYYY-MM". */
  fromMonth: string;
  /** Day of the month the amount is released (1–28). */
  dayOfMonth: number;
  /** At most this much per employee and calendar year (for example 12 ADV days); null = no maximum. */
  yearTotal: number | null;
  scope: AccrualScope;
  /** Employees for `only` and `except`. */
  employeeIds: string[];
  /** Months that were undone and are not added again. */
  skippedMonths: string[];
  createdAt: string;
  updatedAt: string;
}

/** One month of a rule: how many employees got how much. */
export interface AccrualMonthDto {
  ruleId: string;
  /** "YYYY-MM" */
  month: string;
  employees: number;
  total: number;
  /** ISO instant of the first increase of that month. */
  at: string;
}

export interface AccrualOverviewDto {
  rules: AccrualRuleDto[];
  history: AccrualMonthDto[];
}

export const ACCRUAL_LIMITS = {
  rules: 20,
  nameLength: 80,
  amountMax: 100,
  yearTotalMax: 1000,
  employees: 500,
  /** How many months a new rule may reach back. */
  monthsBack: 12,
  historyMonths: 24,
} as const;

/** "YYYY-MM" plus `n` months. */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y!, m! - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Months from `from` up to and including `to` ("YYYY-MM"), oldest first. */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let m = from; m <= to && out.length < 1200; m = addMonths(m, 1)) out.push(m);
  return out;
}
