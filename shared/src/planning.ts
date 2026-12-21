/**
 * Planning: work schedule templates (which weekdays, which time blocks),
 * public holiday templates (one list per year), and which employees follow
 * which template. See docs/ARCHITECTURE.md ("Planning and time clock").
 *
 * Times of day are "HH:MM" in the organization's time zone (ORG_TIME_ZONE).
 */

/** Until organization settings exist (roadmap), every date and time of day is in this zone. */
export const ORG_TIME_ZONE = "Europe/Brussels";

/** ISO weekday: 1 = Monday ... 7 = Sunday. */
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export interface TimeBlock {
  /** "HH:MM" */
  start: string;
  /** "HH:MM", after start, same day. */
  end: string;
}

/** Blocks per weekday; a day without blocks is not a working day. Gaps between blocks are breaks. */
export type WeekPlan = Record<Weekday, TimeBlock[]>;

export const PLANNING_LIMITS = {
  nameLength: 80,
  blocksPerDay: 4,
  holidaysPerTemplate: 40,
  holidayNameLength: 80,
} as const;

export interface ScheduleTemplateDto {
  id: string;
  name: string;
  week: WeekPlan;
  /** Planned minutes per week, for the overview. */
  weeklyMinutes: number;
  /** Employees linked to this template now or later. */
  employeeCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface Holiday {
  /** "YYYY-MM-DD" */
  date: string;
  name: string;
}

export interface HolidayTemplateDto {
  id: string;
  name: string;
  year: number;
  holidays: Holiday[];
  employeeCount: number;
  updatedAt: string;
}

/** A holiday list fetched from the public holiday service; not saved until the admin saves the template. */
export interface HolidaySyncResult {
  year: number;
  holidays: Holiday[];
}

/** One period in which an employee follows a schedule template. */
export interface ScheduleAssignmentDto {
  id: string;
  templateId: string;
  templateName: string;
  /** "YYYY-MM-DD" */
  validFrom: string;
  /** "YYYY-MM-DD", inclusive; null = open-ended. */
  validTo: string | null;
}

export interface EmployeePlanningDto {
  employeeId: string;
  displayName: string;
  department: string;
  /** Newest first. */
  schedules: ScheduleAssignmentDto[];
  holidayTemplates: { id: string; name: string; year: number }[];
}

// --- Helpers -----------------------------------------------------------------

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isTimeOfDay(v: string): boolean {
  return HHMM.test(v);
}

/** "08:30" -> 510 */
export function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h! * 60 + m!;
}

/** 510 -> "08:30" */
export function hhmmOf(minutes: number): string {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

export function blockMinutes(blocks: readonly TimeBlock[]): number {
  return blocks.reduce((sum, b) => sum + Math.max(0, minutesOf(b.end) - minutesOf(b.start)), 0);
}

/** Minutes between consecutive blocks: the planned breaks of a day. */
export function plannedBreakMinutes(blocks: readonly TimeBlock[]): number {
  let total = 0;
  for (let i = 1; i < blocks.length; i++) total += Math.max(0, minutesOf(blocks[i]!.start) - minutesOf(blocks[i - 1]!.end));
  return total;
}

export function weeklyMinutes(week: WeekPlan): number {
  return WEEKDAYS.reduce((sum, d) => sum + blockMinutes(week[d] ?? []), 0);
}

export function emptyWeek(): WeekPlan {
  return { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] };
}

/** ISO weekday of a "YYYY-MM-DD" date. */
export function weekdayOf(isoDate: string): Weekday {
  const [y, m, d] = isoDate.split("-").map(Number);
  const js = new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay();
  return (js === 0 ? 7 : js) as Weekday;
}

/** The calendar date and time of day of an instant, in ORG_TIME_ZONE. */
/** The instant of a local date and time ("YYYY-MM-DD", "HH:MM") in the organization's time zone. */
export function zonedInstant(date: string, time: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [h, min] = time.split(":").map(Number);
  const asUtc = Date.UTC(y!, m! - 1, d!, h!, min!);
  // Correct by the zone's offset at that moment; a second pass handles a DST change in between.
  let at = asUtc;
  for (let i = 0; i < 2; i++) {
    const p = localParts(new Date(at));
    const [py, pm, pd] = p.date.split("-").map(Number);
    const [ph, pmin] = p.time.split(":").map(Number);
    at += asUtc - Date.UTC(py!, pm! - 1, pd!, ph!, pmin!);
  }
  return new Date(at);
}

export function localParts(at: Date): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: ORG_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour")}:${get("minute")}` };
}

/** Every date of a month: "2027-03" -> ["2027-03-01", ...]. */
export function datesOfMonth(month: string): string[] {
  const [y, m] = month.split("-").map(Number);
  const days = new Date(Date.UTC(y!, m!, 0)).getUTCDate();
  return Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
}
