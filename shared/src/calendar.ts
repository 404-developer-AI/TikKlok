/**
 * Microsoft 365 calendar sync: leave requests and public holidays written to
 * the calendar chosen per employee.
 */

/** A calendar of the employee's mailbox that TikKlok may write to. */
export interface CalendarOptionDto {
  id: string;
  name: string;
  isDefault: boolean;
}

export interface EmployeeCalendarDto {
  /** The mailbox used (e-mail address), or null when the employee has no sign-in account. */
  mailbox: string | null;
  calendarId: string | null;
  calendarName: string;
  /** Events TikKlok keeps in this employee's calendar. */
  synced: number;
  /** Events that could not be written yet, with the reason (a message). */
  failed: { message: string; count: number }[];
}

export interface HolidayToSyncDto {
  /** "YYYY-MM-DD" */
  date: string;
  name: string;
}

/** Public holidays on a working day of one employee that are not in the calendar yet. */
export interface HolidaySyncEmployeeDto {
  employeeId: string;
  displayName: string;
  calendarName: string;
  holidays: HolidayToSyncDto[];
}

export interface HolidaySyncResultDto {
  synced: number;
  failed: { employeeId: string; date: string; message: string }[];
}

export const CALENDAR_LIMITS = {
  /** Public holidays synced in one click. */
  syncItems: 500,
} as const;
