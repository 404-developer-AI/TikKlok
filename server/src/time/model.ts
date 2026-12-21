/**
 * Planning and hours: loading what applies to an employee and computing each
 * day. The day rules live in `computeDay` (pure, no database).
 */
import {
  applyClockRules,
  blockMinutes,
  localParts,
  minutesOf,
  plannedBreakMinutes,
  weekdayOf,
  type BreakSource,
  type ClockRule,
  type DayIssue,
  type DayLeaveDto,
  type Holiday,
  type PunchKind,
  type TimeBlock,
  type TimeDayDto,
  type WeekPlan,
} from "@tikklok/shared";
import { and, asc, eq, gte, inArray, lte, or, isNull } from "drizzle-orm";
import { db, schema } from "../db/index.js";
import { getSetting } from "../lib/settings.js";
import { loadDayLeave } from "../leave/model.js";

export interface Punch {
  id: string;
  kind: PunchKind;
  at: Date;
  auto: boolean;
}

export interface DayRow {
  calcStart: string | null;
  calcEnd: string | null;
  breakMinutes: number | null;
  breakSource: string | null;
  note: string;
  approvedAt: Date | null;
  approvedBy: string | null;
  calcFrozen: boolean;
  frozenStart: string | null;
  frozenEnd: string | null;
}

/** The clock rules that apply to one employee (see shared/src/clockRules.ts). */
export interface ClockRuleContext {
  employeeId: string;
  rules: readonly ClockRule[];
}

interface Assignment {
  validFrom: string;
  validTo: string | null;
  week: WeekPlan;
}

/** Everything needed to compute the days of one employee in a date range. */
export interface EmployeeTimeData {
  assignments: Assignment[];
  holidays: Map<string, string>;
  punchesByDate: Map<string, Punch[]>;
  rows: Map<string, DayRow>;
  approverNames: Map<string, string>;
  /** Approved leave lines per date. */
  leave: Map<string, DayLeaveDto[]>;
  clockRules: ClockRuleContext;
}

export function todayLocal(): string {
  return localParts(new Date()).date;
}

/** The planned blocks of a date: from the assignment that covers it, none on a holiday. */
export function blocksFor(assignments: readonly Assignment[], date: string): TimeBlock[] {
  const a = assignments.find((x) => x.validFrom <= date && (x.validTo === null || x.validTo >= date));
  return a ? [...(a.week[weekdayOf(date)] ?? [])].sort((p, q) => minutesOf(p.start) - minutesOf(q.start)) : [];
}

/** Minutes of the planned gaps that the worked span fully covers (a full working day). */
function coveredPlannedBreak(blocks: readonly TimeBlock[], start: number, end: number): number {
  let total = 0;
  for (let i = 1; i < blocks.length; i++) {
    const gapStart = minutesOf(blocks[i - 1]!.end);
    const gapEnd = minutesOf(blocks[i]!.start);
    if (gapEnd > gapStart && start <= gapStart && end >= gapEnd) total += gapEnd - gapStart;
  }
  return total;
}

/**
 * One day. Calculation times default to the first clock-in and last clock-out
 * after the clock rules (frozen on approval); a stored correction wins. Break: a stored value, else the time between a
 * clock-out and the next clock-in, else the planned break when the span
 * covers it (a full day), else none. Approved leave counts next to the
 * worked time in the difference.
 */
export function computeDay(
  date: string,
  blocks: TimeBlock[],
  holiday: string | null,
  punches: readonly Punch[],
  row: DayRow | undefined,
  today: string,
  approverName: string | null,
  leave: readonly DayLeaveDto[] = [],
  clockRules: ClockRuleContext | null = null,
): TimeDayDto {
  const leaveMinutes = leave.reduce((s, l) => s + l.minutes, 0);
  const planned = holiday ? [] : blocks;
  const plannedMinutes = blockMinutes(planned);
  const times = punches.map((p) => ({ ...p, time: localParts(p.at).time }));
  const ins = times.filter((p) => p.kind === "in");
  const outs = times.filter((p) => p.kind === "out");
  const clockIn = ins[0]?.time ?? null;
  const lastOut = outs[outs.length - 1];
  const clockOut = lastOut && ins[0] && lastOut.at > ins[0].at ? lastOut.time : null;
  // The automatic clock-out only closes the clock; it is not an end time.
  const autoOut = Boolean(clockOut && lastOut!.auto);

  // Time away between a clock-out and the next clock-in.
  let punchGaps = 0;
  for (let i = 1; i < times.length; i++) {
    if (times[i - 1]!.kind === "out" && times[i]!.kind === "in") {
      punchGaps += Math.round((times[i]!.at.getTime() - times[i - 1]!.at.getTime()) / 60_000);
    }
  }

  // The clock rules turn a clock time into a calculation time. An approved day
  // keeps the times it was approved with, so changing a rule never moves it.
  const weekday = weekdayOf(date);
  const endPunch = autoOut ? null : clockOut;
  let ruleStart = clockIn;
  let ruleEnd = endPunch;
  let startRule: string | null = null;
  let endRule: string | null = null;
  if (row?.calcFrozen) {
    ruleStart = row.frozenStart ?? clockIn;
    ruleEnd = row.frozenEnd ?? endPunch;
  } else if (clockRules) {
    if (clockIn) ({ time: ruleStart, rule: startRule } = applyClockRules(clockRules.rules, "in", clockIn, clockRules.employeeId, weekday));
    if (endPunch) ({ time: ruleEnd, rule: endRule } = applyClockRules(clockRules.rules, "out", endPunch, clockRules.employeeId, weekday));
    // A rule may never turn the day inside out.
    if (ruleStart && ruleEnd && minutesOf(ruleEnd) <= minutesOf(ruleStart)) {
      ruleStart = clockIn;
      ruleEnd = endPunch;
      startRule = endRule = null;
    }
  }
  const calcStart = row?.calcStart ?? ruleStart;
  const calcEnd = row?.calcEnd ?? ruleEnd;
  const span = calcStart && calcEnd ? minutesOf(calcEnd) - minutesOf(calcStart) : 0;

  let breakMinutes = 0;
  let breakSource: BreakSource = "none";
  if (row?.breakMinutes !== null && row?.breakMinutes !== undefined) {
    breakMinutes = row.breakMinutes;
    breakSource = (row.breakSource as BreakSource) ?? "employee";
  } else if (punchGaps > 0) {
    breakMinutes = punchGaps;
    breakSource = "punches";
  } else if (span > 0 && planned.length >= 2) {
    breakMinutes = coveredPlannedBreak(planned, minutesOf(calcStart!), minutesOf(calcEnd!));
    if (breakMinutes > 0) breakSource = "planned";
  }

  const workedMinutes = span > 0 ? Math.max(0, span - breakMinutes) : 0;
  const isPast = date < today;
  const issues: DayIssue[] = [];
  if (outs.length > 0 && ins.length === 0) issues.push("missing_in");
  if (isPast && times.length && times[times.length - 1]!.kind === "in" && !row?.calcEnd) issues.push("missing_out");
  if (isPast && plannedMinutes > 0 && times.length === 0 && !row?.calcStart && leaveMinutes === 0) issues.push("no_punches");
  if (plannedMinutes === 0 && workedMinutes > 0) issues.push("unplanned");
  if (autoOut && !row?.calcEnd) issues.push("auto_out");

  return {
    date,
    planned: { blocks: planned, minutes: plannedMinutes, breakMinutes: plannedBreakMinutes(planned) },
    holiday,
    punches: times.map((p) => ({ id: p.id, kind: p.kind, at: p.at.toISOString(), time: p.time, auto: p.auto })),
    clockIn,
    clockOut,
    autoOut,
    servicedesk: { loginStart: null, registrationStart: null, registrationEnd: null },
    calcStart,
    calcEnd,
    calcEdited: Boolean(row?.calcStart || row?.calcEnd),
    ruleStart,
    ruleEnd,
    startRule: row?.calcStart ? null : startRule,
    endRule: row?.calcEnd ? null : endRule,
    breakMinutes,
    breakSource,
    workedMinutes,
    leave: [...leave],
    leaveMinutes,
    // Future days, and today until the employee has clocked out, do not count yet,
    // so a month or a day in progress does not show a shortage. A day fully on
    // leave without clock times is over as well.
    diffMinutes:
      date > today ||
      (date === today && !(calcEnd && times[times.length - 1]?.kind !== "in") && !(times.length === 0 && leaveMinutes > 0))
        ? 0
        : // Leave only fills the planned time that was not worked: leave on a worked
          // day, or more leave than planned, never turns into overtime.
          workedMinutes + Math.min(leaveMinutes, Math.max(0, plannedMinutes - workedMinutes)) - plannedMinutes,
    note: row?.note ?? "",
    approved: Boolean(row?.approvedAt),
    approvedBy: approverName,
    approvedAt: row?.approvedAt?.toISOString() ?? null,
    issues,
  };
}

function shiftDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + days)).toISOString().slice(0, 10);
}

export async function loadAssignments(employeeIds: string[], from: string, to: string): Promise<Map<string, Assignment[]>> {
  const out = new Map<string, Assignment[]>();
  if (!employeeIds.length) return out;
  const rows = await db
    .select({ a: schema.employeeSchedules, week: schema.scheduleTemplates.week })
    .from(schema.employeeSchedules)
    .innerJoin(schema.scheduleTemplates, eq(schema.scheduleTemplates.id, schema.employeeSchedules.templateId))
    .where(
      and(
        inArray(schema.employeeSchedules.employeeId, employeeIds),
        lte(schema.employeeSchedules.validFrom, to),
        or(isNull(schema.employeeSchedules.validTo), gte(schema.employeeSchedules.validTo, from)),
      ),
    );
  for (const r of rows) {
    const list = out.get(r.a.employeeId) ?? [];
    list.push({ validFrom: r.a.validFrom, validTo: r.a.validTo, week: r.week as WeekPlan });
    out.set(r.a.employeeId, list);
  }
  return out;
}

export async function loadHolidays(employeeIds: string[], years: number[]): Promise<Map<string, Map<string, string>>> {
  const out = new Map<string, Map<string, string>>();
  if (!employeeIds.length) return out;
  const rows = await db
    .select({ employeeId: schema.employeeHolidayTemplates.employeeId, holidays: schema.holidayTemplates.holidays })
    .from(schema.employeeHolidayTemplates)
    .innerJoin(schema.holidayTemplates, eq(schema.holidayTemplates.id, schema.employeeHolidayTemplates.templateId))
    .where(and(inArray(schema.employeeHolidayTemplates.employeeId, employeeIds), inArray(schema.employeeHolidayTemplates.year, years)));
  for (const r of rows) {
    const map = out.get(r.employeeId) ?? new Map<string, string>();
    for (const h of r.holidays as Holiday[]) map.set(h.date, h.name);
    out.set(r.employeeId, map);
  }
  return out;
}

/** Loads punches, corrections, planning and holidays of employees for [from, to]. */
export async function loadTimeData(employeeIds: string[], from: string, to: string): Promise<Map<string, EmployeeTimeData>> {
  const years = [...new Set([Number(from.slice(0, 4)), Number(to.slice(0, 4))])];
  // A day wide margin on both sides; punches are then grouped by their local date.
  const fromInstant = new Date(`${shiftDate(from, -1)}T00:00:00Z`);
  const toInstant = new Date(`${shiftDate(to, 2)}T00:00:00Z`);
  const [assignments, holidays, punches, rows, leave, ruleSettings] = await Promise.all([
    loadAssignments(employeeIds, from, to),
    loadHolidays(employeeIds, years),
    employeeIds.length
      ? db
          .select()
          .from(schema.timePunches)
          .where(
            and(
              inArray(schema.timePunches.employeeId, employeeIds),
              gte(schema.timePunches.at, fromInstant),
              lte(schema.timePunches.at, toInstant),
            ),
          )
          .orderBy(asc(schema.timePunches.at))
      : [],
    employeeIds.length
      ? db
          .select()
          .from(schema.timeDays)
          .where(and(inArray(schema.timeDays.employeeId, employeeIds), gte(schema.timeDays.date, from), lte(schema.timeDays.date, to)))
      : [],
    loadDayLeave(employeeIds, from, to),
    getSetting("clockRules"),
  ]);

  const approverIds = [...new Set(rows.map((r) => r.approvedBy).filter((x): x is string => Boolean(x)))];
  const approverNames = new Map<string, string>();
  if (approverIds.length) {
    const users = await db
      .select({ id: schema.users.id, name: schema.users.displayName })
      .from(schema.users)
      .where(inArray(schema.users.id, approverIds));
    for (const u of users) approverNames.set(u.id, u.name);
  }

  const out = new Map<string, EmployeeTimeData>();
  for (const id of employeeIds) {
    out.set(id, {
      assignments: assignments.get(id) ?? [],
      holidays: holidays.get(id) ?? new Map(),
      punchesByDate: new Map(),
      rows: new Map(),
      approverNames,
      leave: leave.get(id) ?? new Map(),
      clockRules: { employeeId: id, rules: ruleSettings.rules },
    });
  }
  for (const p of punches) {
    const data = out.get(p.employeeId)!;
    const date = localParts(p.at).date;
    if (date < from || date > to) continue;
    const list = data.punchesByDate.get(date) ?? [];
    list.push({ id: p.id, kind: p.kind as PunchKind, at: p.at, auto: p.auto });
    data.punchesByDate.set(date, list);
  }
  for (const r of rows) out.get(r.employeeId)!.rows.set(r.date, r);
  return out;
}

export function computeDays(data: EmployeeTimeData, dates: string[], today = todayLocal()): TimeDayDto[] {
  return dates.map((date) => {
    const row = data.rows.get(date);
    return computeDay(
      date,
      blocksFor(data.assignments, date),
      data.holidays.get(date) ?? null,
      data.punchesByDate.get(date) ?? [],
      row,
      today,
      row?.approvedBy ? (data.approverNames.get(row.approvedBy) ?? null) : null,
      data.leave.get(date) ?? [],
      data.clockRules,
    );
  });
}

/**
 * Public holidays of a year that fall on a day the employee does not work
 * (no planned blocks): each one adds a day to the paid public holiday counter.
 */
export async function holidayReplacementDays(
  employeeId: string,
  year: number,
): Promise<{ days: { date: string; name: string }[]; linked: boolean }> {
  const from = `${year}-01-01`;
  const to = `${year}-12-31`;
  const [assignments, holidays] = await Promise.all([loadAssignments([employeeId], from, to), loadHolidays([employeeId], [year])]);
  const list = assignments.get(employeeId) ?? [];
  const days: { date: string; name: string }[] = [];
  for (const [date, name] of holidays.get(employeeId) ?? []) {
    if (!date.startsWith(String(year))) continue;
    // A date outside every planning period falls back to the weekend.
    const covered = list.some((a) => a.validFrom <= date && (a.validTo === null || a.validTo >= date));
    const off = covered ? blocksFor(list, date).length === 0 : weekdayOf(date) >= 6;
    if (off) days.push({ date, name });
  }
  days.sort((a, b) => a.date.localeCompare(b.date));
  // A linked template shows up in the map even when it has no days.
  return { days, linked: holidays.has(employeeId) };
}
