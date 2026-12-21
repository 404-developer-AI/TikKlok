/**
 * Time clock and timesheets ("performances"). An employee clocks in and out;
 * the calculation start and end default to those punches and may be corrected
 * by the employee until HR or the employer approves the day.
 * See docs/ARCHITECTURE.md ("Planning and time clock").
 */
import type { DayLeaveDto } from "./leave.js";
import type { TimeBlock } from "./planning.js";

export type PunchKind = "in" | "out";

/** On a half day, a span this much longer than planned makes the clock ask about a break. */
export const BREAK_QUESTION_MARGIN_MINUTES = 15;

export const TIME_LIMITS = {
  noteLength: 300,
  breakMinutesMax: 240,
} as const;

/** Why a break is subtracted on a day. */
export type BreakSource =
  /** Full day: the planned gap between blocks. */
  | "planned"
  /** The employee answered the break question, or corrected it. */
  | "employee"
  /** Corrected by HR or the employer. */
  | "manager"
  /** Clocked out and in again during the day. */
  | "punches"
  | "none";

export type DayIssue =
  /** Clocked out without a clock-in that day. */
  | "missing_in"
  /** A clock-in without a clock-out (on a day that is over). */
  | "missing_out"
  /** Planned to work but no punches and no holiday. */
  | "no_punches"
  /** Worked on a day without planning. */
  | "unplanned"
  /** Not clocked out: the clock closed automatically. The real end time is still to fill in. */
  | "auto_out";

export interface PunchDto {
  id: string;
  kind: PunchKind;
  /** ISO instant */
  at: string;
  /** "HH:MM" in the organization's time zone. */
  time: string;
  /** A clock-out set by the automatic clock-out, not by the employee. */
  auto: boolean;
}

export interface TimeDayDto {
  /** "YYYY-MM-DD" */
  date: string;
  planned: { blocks: TimeBlock[]; minutes: number; breakMinutes: number };
  /** Name of the public holiday, if any. */
  holiday: string | null;
  punches: PunchDto[];
  /** First clock-in and last clock-out of the day, "HH:MM". */
  clockIn: string | null;
  clockOut: string | null;
  /** The last clock-out was the automatic one. */
  autoOut: boolean;
  /** Filled later from the servicedesk; always null for now. */
  servicedesk: { loginStart: string | null; registrationStart: string | null; registrationEnd: string | null };
  /** What counts: the clock after the clock rules, corrected by the employee or a manager. */
  calcStart: string | null;
  calcEnd: string | null;
  /** Corrected by hand (a manual time wins over the rules). */
  calcEdited: boolean;
  /** The clock time after the clock rules, without manual corrections. */
  ruleStart: string | null;
  ruleEnd: string | null;
  /** Name of the clock rule that set the calculation start or end, if any. */
  startRule: string | null;
  endRule: string | null;
  breakMinutes: number;
  breakSource: BreakSource;
  workedMinutes: number;
  /** Approved leave on this day. */
  leave: DayLeaveDto[];
  leaveMinutes: number;
  /** workedMinutes + leaveMinutes - planned minutes (positive = overtime). */
  diffMinutes: number;
  note: string;
  approved: boolean;
  approvedBy: string | null;
  approvedAt: string | null;
  issues: DayIssue[];
}

export interface TimesheetDto {
  employeeId: string;
  displayName: string;
  /** "YYYY-MM" */
  month: string;
  days: TimeDayDto[];
  totals: {
    plannedMinutes: number;
    workedMinutes: number;
    leaveMinutes: number;
    diffMinutes: number;
    /** Days with hours or planning. */
    days: number;
    approvedDays: number;
    issueDays: number;
  };
  /** The caller may correct calculation times of open days. */
  canEdit: boolean;
  canApprove: boolean;
  /** The caller may change the leave lines of open days (HR, employer; never on their own days). */
  canEditLeave: boolean;
}

/** One line per employee on the monthly overview. */
export interface TimesheetSummaryDto {
  employeeId: string;
  displayName: string;
  department: string;
  plannedMinutes: number;
  workedMinutes: number;
  leaveMinutes: number;
  diffMinutes: number;
  days: number;
  approvedDays: number;
  issueDays: number;
}

export interface ClockStateDto {
  /** null when the signed-in user is not an employee (no clock). */
  employeeId: string | null;
  clockedIn: boolean;
  /** ISO instant of the open clock-in. */
  since: string | null;
  /** Today's punches. */
  today: PunchDto[];
  /** Recent days the clock closed automatically and the end time is still open ("YYYY-MM-DD"). */
  missedClockOut: string[];
}

/** Closes clocks that are still open at a fixed time of day. Managed under Planning. */
export interface TimeClockSettings {
  autoClockOut: boolean;
  /** "HH:MM" in the organization's time zone. */
  autoClockOutTime: string;
}

export const DEFAULT_TIME_CLOCK: TimeClockSettings = { autoClockOut: true, autoClockOutTime: "22:00" };

/** How far back the clock reminds an employee of a missed clock-out. */
export const MISSED_CLOCK_OUT_DAYS = 14;

/** Sent back with 409 `break_question` when clocking out on a half day that ran long. */
export interface BreakQuestion {
  plannedMinutes: number;
  spanMinutes: number;
}

/** "450" minutes -> "7:30"; negative with a minus sign. */
export function formatMinutes(minutes: number): string {
  const sign = minutes < 0 ? "−" : "";
  const m = Math.abs(Math.round(minutes));
  return `${sign}${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
}
