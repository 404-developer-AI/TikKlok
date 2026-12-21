/**
 * Leave: an employee requests leave on a counter for a period; the employer,
 * HR or an admin approves or refuses it. Only approved leave counts against
 * the counter and on the timesheet. Cancelling approved leave is itself a
 * request that needs approval. See docs/ARCHITECTURE.md ("Leave").
 */
import type { CounterTypeKey, CounterUnit } from "./employees.js";
import { blockMinutes, hhmmOf, minutesOf, type TimeBlock } from "./planning.js";

/** Counters an employee can request leave on. Sickness, work accidents and unauthorized absence are entered by HR on the day. */
export const REQUESTABLE_COUNTERS = [
  "statutory_holiday",
  "carried_holiday_y1",
  "carried_holiday_y2",
  "paid_public_holiday",
  "paid_compensatory_rest",
  "recuperation",
  "short_leave",
  "family_leave",
  "paternity_leave",
  "authorized_absence",
] as const satisfies readonly CounterTypeKey[];

export function isRequestableCounter(key: string): boolean {
  return (REQUESTABLE_COUNTERS as readonly string[]).includes(key);
}

export const LEAVE_LIMITS = {
  /** Calendar days in one request. */
  maxDays: 92,
  commentLength: 500,
  /** Leave lines on one day (day correction). */
  entriesPerDay: 4,
  minutesPerDayMax: 24 * 60,
} as const;

/** A whole day or half a day of the planned hours, or a number of hours (half day and hours only for one date). */
export type LeavePortion = "full" | "half" | "hours";

/** Which half of the day a half-day request takes. */
export type HalfDayPart = "am" | "pm";

/** A time span on one day, "HH:MM". */
export interface TimeSpan {
  start: string;
  end: string;
}

/**
 * The planned blocks of one half of a day: the blocks before (am) or after
 * (pm) the longest planned break. A day with one block is split in the middle.
 */
export function halfDayBlocks(blocks: readonly TimeBlock[], part: HalfDayPart): TimeBlock[] {
  const sorted = [...blocks].sort((a, b) => minutesOf(a.start) - minutesOf(b.start));
  if (!sorted.length) return [];
  if (sorted.length === 1) {
    const b = sorted[0]!;
    const mid = hhmmOf(Math.round((minutesOf(b.start) + minutesOf(b.end)) / 2));
    return [part === "am" ? { start: b.start, end: mid } : { start: mid, end: b.end }];
  }
  let split = 0;
  let longest = -1;
  for (let i = 0; i < sorted.length - 1; i++) {
    const gap = minutesOf(sorted[i + 1]!.start) - minutesOf(sorted[i]!.end);
    if (gap > longest) {
      longest = gap;
      split = i;
    }
  }
  return part === "am" ? sorted.slice(0, split + 1) : sorted.slice(split + 1);
}

/** Planned minutes inside a time span (breaks between blocks do not count). */
export function overlapMinutes(blocks: readonly TimeBlock[], span: TimeSpan): number {
  const s = minutesOf(span.start);
  const e = minutesOf(span.end);
  return blocks.reduce((sum, b) => sum + Math.max(0, Math.min(e, minutesOf(b.end)) - Math.max(s, minutesOf(b.start))), 0);
}

/** First start to last end of a list of blocks, or null when there are none. */
export function spanOf(blocks: readonly TimeBlock[]): TimeSpan | null {
  if (!blocks.length || blockMinutes(blocks) <= 0) return null;
  const sorted = [...blocks].sort((a, b) => minutesOf(a.start) - minutesOf(b.start));
  return { start: sorted[0]!.start, end: sorted.reduce((m, b) => (minutesOf(b.end) > minutesOf(m) ? b.end : m), sorted[0]!.end) };
}

export type LeaveRequestKind = "take" | "cancel";

export type LeaveRequestStatus = "pending" | "approved" | "refused" | "withdrawn" | "cancelled";

/** One date of a request, or one leave line on a day. */
export interface LeaveDayAmount {
  /** "YYYY-MM-DD" */
  date: string;
  minutes: number;
  /** Part of the planned day: 1, 0.5, or minutes / planned minutes. */
  days: number;
}

export interface LeaveRequestDto {
  id: string;
  employeeId: string;
  employeeName: string;
  kind: LeaveRequestKind;
  /** For a cancellation: the approved request it cancels. */
  cancelsId: string | null;
  counterType: CounterTypeKey;
  unit: CounterUnit;
  from: string;
  to: string;
  portion: LeavePortion;
  /** Half day: morning or afternoon (null for requests from before 0.7). */
  halfPart: HalfDayPart | null;
  /** Hours: the times asked for (null for requests from before 0.7). */
  startTime: string | null;
  endTime: string | null;
  days: LeaveDayAmount[];
  /** In the counter's unit (hours or days). */
  amount: number;
  comment: string;
  status: LeaveRequestStatus;
  createdAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
  decisionNote: string;
  /** Approved leave with a cancellation still waiting for a decision. */
  cancelPending: boolean;
  /** Pending only: the counter would go below zero once approved. */
  belowZero: boolean;
}

/** What a request would take, before it is sent. */
export interface LeavePreviewDto {
  days: LeaveDayAmount[];
  amount: number;
  unit: CounterUnit;
  /** Remaining minus everything still pending minus this request. */
  remainingAfter: number;
  /** For a half day or hours: the time it covers on that date. */
  span: TimeSpan | null;
}

/** A leave line on a day of the timesheet. */
export interface DayLeaveDto {
  counterType: CounterTypeKey;
  minutes: number;
  /** null when HR or the employer entered it in the day correction. */
  requestId: string | null;
}

/** E-mail notifications about leave, sent with Microsoft Graph from a mailbox the admin chooses. */
export interface LeaveMailSettings {
  enabled: boolean;
  /** The mailbox the mails are sent from, e.g. noreply@example.com. */
  fromMailbox: string;
  /**
   * Who gets a new request or cancellation: everyone who may approve leave, or
   * only the chosen approvers. A chosen person who loses the permission gets nothing.
   */
  recipients: "approvers" | "selected";
  /** User ids for `selected`. */
  recipientUserIds: string[];
}

export const DEFAULT_LEAVE_MAIL: LeaveMailSettings = { enabled: false, fromMailbox: "", recipients: "approvers", recipientUserIds: [] };

/** Someone who may approve leave and so can receive the request mails. */
export interface LeaveApproverOption {
  id: string;
  displayName: string;
  email: string;
}

export interface LeaveMailSettingsDto extends LeaveMailSettings {
  approvers: LeaveApproverOption[];
}

/** Amount of a list of days in a counter's unit, rounded to 2 decimals. */
export function leaveAmount(days: readonly LeaveDayAmount[], unit: CounterUnit): number {
  const total = unit === "days" ? days.reduce((s, d) => s + d.days, 0) : days.reduce((s, d) => s + d.minutes, 0) / 60;
  return Math.round(total * 100) / 100;
}

/** Part of the planned day that `minutes` covers, rounded to 2 decimals (0 on a day without planning). */
export function dayFraction(minutes: number, plannedMinutes: number): number {
  if (plannedMinutes <= 0) return 0;
  return Math.round(Math.min(1, minutes / plannedMinutes) * 100) / 100;
}
