/**
 * Leave: what a request takes per date (from the planning), whether a day
 * still has room, what is used on each counter, and the leave lines shown on
 * the timesheet. See docs/ARCHITECTURE.md ("Leave").
 */
import {
  COUNTER_TYPES,
  LEAVE_LIMITS,
  blockMinutes,
  dayFraction,
  formatMinutes,
  halfDayBlocks,
  leaveAmount,
  overlapMinutes,
  spanOf,
  type HalfDayPart,
  type TimeBlock,
  type TimeSpan,
  type CounterDto,
  type CounterTypeKey,
  type DayLeaveDto,
  type LeaveDayAmount,
  type LeavePortion,
} from "@tikklok/shared";
import { and, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { db, schema, type Db, type Tx } from "../db/index.js";
import { badRequest, conflict } from "../lib/errors.js";
import { accruedFor, lockedFor } from "./accruals.js";
import { blocksFor, computeDays, holidayReplacementDays, loadAssignments, loadHolidays, loadTimeData } from "../time/model.js";

type Exec = Db | Tx;

export function unitOf(counterType: string) {
  return COUNTER_TYPES.find((c) => c.key === counterType)?.unit ?? "hours";
}

function eachDate(from: string, to: string): string[] {
  const out: string[] = [];
  const [y, m, d] = from.split("-").map(Number);
  for (let i = 0; ; i++) {
    const date = new Date(Date.UTC(y!, m! - 1, d! + i)).toISOString().slice(0, 10);
    if (date > to) return out;
    out.push(date);
  }
}

/** Calendar days from `from` to `to`, both included. */
export function spanDays(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
}

/** Planned blocks per date of an employee (none on a public holiday or a day off). */
export async function plannedBlocks(employeeId: string, from: string, to: string): Promise<Map<string, TimeBlock[]>> {
  const years = [...new Set([Number(from.slice(0, 4)), Number(to.slice(0, 4))])];
  const [assignments, holidays] = await Promise.all([loadAssignments([employeeId], from, to), loadHolidays([employeeId], years)]);
  const list = assignments.get(employeeId) ?? [];
  const hol = holidays.get(employeeId);
  const out = new Map<string, TimeBlock[]>();
  for (const date of eachDate(from, to)) out.set(date, hol?.has(date) ? [] : blocksFor(list, date));
  return out;
}

/** Planned minutes per date of an employee (0 on a public holiday or a day off). */
export async function plannedMinutes(employeeId: string, from: string, to: string): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  for (const [date, blocks] of await plannedBlocks(employeeId, from, to)) out.set(date, blockMinutes(blocks));
  return out;
}

function blocksText(blocks: readonly TimeBlock[]): string {
  return blocks.map((b) => `${b.start}–${b.end}`).join(", ") || "—";
}

/** How a part-day request is given: a half (am/pm) or a time span; `minutes` only for old hours requests. */
export interface PartOfDay {
  halfPart?: HalfDayPart | null;
  startTime?: string | null;
  endTime?: string | null;
  minutes?: number | null;
}

/** The half or times of a stored request; old hours requests only have their minutes. */
export function partOfRequest(r: {
  portion: string;
  halfPart: string | null;
  startTime: string | null;
  endTime: string | null;
  days: unknown;
}): PartOfDay {
  return {
    halfPart: r.halfPart as HalfDayPart | null,
    startTime: r.startTime,
    endTime: r.endTime,
    minutes: r.portion === "hours" && !r.startTime ? ((r.days as LeaveDayAmount[])[0]?.minutes ?? null) : null,
  };
}

/**
 * The time a request covers on one day, for the calendar: the whole planned
 * day, its morning or afternoon blocks, or the hours asked for. Null when it
 * cannot be told (no planning, or a request from before 0.7).
 */
export function leaveSpanOn(blocks: readonly TimeBlock[], portion: LeavePortion, part: PartOfDay): TimeSpan | null {
  if (portion === "full") return spanOf(blocks);
  if (portion === "half") return part.halfPart ? spanOf(halfDayBlocks(blocks, part.halfPart)) : null;
  return part.startTime && part.endTime ? { start: part.startTime, end: part.endTime } : null;
}

/**
 * What a request takes per date: every planned working day of the period
 * (weekends, public holidays and days without planning are skipped). A half
 * day or a number of hours is for one date only.
 */
export async function requestDays(
  employeeId: string,
  from: string,
  to: string,
  portion: LeavePortion,
  part: PartOfDay,
): Promise<LeaveDayAmount[]> {
  if (to < from) throw badRequest("endBeforeStart");
  if (spanDays(from, to) > LEAVE_LIMITS.maxDays) throw badRequest("leaveRangeTooLong", { max: LEAVE_LIMITS.maxDays });
  if (from.slice(0, 4) !== to.slice(0, 4)) throw badRequest("leaveOneYear");
  if (portion !== "full" && from !== to) throw badRequest("leavePortionOneDay");
  // New requests always carry a half or times (checked on the route); old ones may not.
  const legacyMinutes = part.minutes ?? null;
  if (portion === "hours" && !(part.startTime && part.endTime) && !legacyMinutes) throw badRequest("leaveTimesRequired");
  if (portion === "hours" && part.startTime && part.endTime && part.endTime <= part.startTime) throw badRequest("leaveTimesOrder");

  const planned = await plannedBlocks(employeeId, from, to);
  const days: LeaveDayAmount[] = [];
  for (const [date, blocks] of planned) {
    const p = blockMinutes(blocks);
    if (p <= 0) continue;
    if (portion === "full") days.push({ date, minutes: p, days: 1 });
    else if (portion === "half") {
      // The morning or afternoon blocks of the planning; old requests without a part: half of the day.
      const minutes = part.halfPart ? blockMinutes(halfDayBlocks(blocks, part.halfPart)) : Math.round(p / 2);
      days.push({ date, minutes, days: 0.5 });
    } else {
      // Only the planned time inside the hours counts (a break in between does not).
      const minutes = part.startTime && part.endTime ? overlapMinutes(blocks, { start: part.startTime, end: part.endTime }) : legacyMinutes!;
      if (minutes <= 0 || minutes > p) throw badRequest("leaveTimesOutsidePlanning", { date, planned: blocksText(blocks) });
      days.push({ date, minutes, days: dayFraction(minutes, p) });
    }
  }
  if (!days.length) throw badRequest("leaveNoWorkingDays");
  return days;
}

/** Serializes leave changes of one employee, so two requests cannot both take the last room on a day. */
export async function lockEmployeeLeave(tx: Tx, employeeId: string): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`leave:${employeeId}`}))`);
}

/**
 * Every date must still have room: approved leave plus pending requests
 * (other than `excludeRequestId`) plus `days` may not exceed the planned hours.
 */
export async function assertRoom(exec: Exec, employeeId: string, days: readonly LeaveDayAmount[], excludeRequestId: string | null): Promise<void> {
  const dates = days.map((d) => d.date);
  if (!dates.length) return;
  const from = dates[0]!;
  const to = dates[dates.length - 1]!;
  const taken = new Map<string, number>();
  const add = (date: string, m: number) => taken.set(date, (taken.get(date) ?? 0) + m);

  const approved = await exec
    .select({ date: schema.leaveDays.date, minutes: schema.leaveDays.minutes })
    .from(schema.leaveDays)
    .where(and(eq(schema.leaveDays.employeeId, employeeId), inArray(schema.leaveDays.date, dates)));
  for (const r of approved) add(r.date, r.minutes);

  const pending = await exec
    .select({ id: schema.leaveRequests.id, days: schema.leaveRequests.days })
    .from(schema.leaveRequests)
    .where(
      and(
        eq(schema.leaveRequests.employeeId, employeeId),
        eq(schema.leaveRequests.kind, "take"),
        eq(schema.leaveRequests.status, "pending"),
        lte(schema.leaveRequests.fromDate, to),
        gte(schema.leaveRequests.toDate, from),
      ),
    );
  for (const p of pending) {
    if (p.id === excludeRequestId) continue;
    for (const d of p.days as LeaveDayAmount[]) if (dates.includes(d.date)) add(d.date, d.minutes);
  }

  const planned = await plannedMinutes(employeeId, from, to);
  for (const d of days) {
    const p = planned.get(d.date) ?? 0;
    const already = taken.get(d.date) ?? 0;
    if (already + d.minutes > p) {
      throw already > 0
        ? conflict("leaveOverlap", "leave_overlap", { date: d.date })
        : badRequest("leaveMoreThanPlanned", { date: d.date, planned: formatMinutes(p) });
    }
  }
}

/** Leave cannot be added to or removed from days whose hours are approved. */
export async function assertDaysOpen(exec: Exec, employeeId: string, dates: readonly string[]): Promise<void> {
  if (!dates.length) return;
  const approved = await exec
    .select({ date: schema.timeDays.date })
    .from(schema.timeDays)
    .where(
      and(
        eq(schema.timeDays.employeeId, employeeId),
        inArray(schema.timeDays.date, [...dates]),
        sql`${schema.timeDays.approvedAt} IS NOT NULL`,
      ),
    );
  if (approved.length) {
    throw conflict("leaveDayApproved", "day_approved", { dates: approved.map((a) => a.date).sort().join(", ") });
  }
}

/** Approved and pending amounts per counter for one year, in each counter's unit. */
export async function counterUsage(employeeId: string, year: number): Promise<Map<string, { approved: number; requested: number }>> {
  const from = `${year}-01-01`;
  const to = `${year}-12-31`;
  const [approved, pending] = await Promise.all([
    db
      .select({
        counterType: schema.leaveDays.counterType,
        minutes: sql<number>`sum(${schema.leaveDays.minutes})::int`,
        days: sql<number>`sum(${schema.leaveDays.days})::float8`,
      })
      .from(schema.leaveDays)
      .where(and(eq(schema.leaveDays.employeeId, employeeId), gte(schema.leaveDays.date, from), lte(schema.leaveDays.date, to)))
      .groupBy(schema.leaveDays.counterType),
    db
      .select({ counterType: schema.leaveRequests.counterType, days: schema.leaveRequests.days })
      .from(schema.leaveRequests)
      .where(
        and(
          eq(schema.leaveRequests.employeeId, employeeId),
          eq(schema.leaveRequests.kind, "take"),
          eq(schema.leaveRequests.status, "pending"),
          gte(schema.leaveRequests.fromDate, from),
          lte(schema.leaveRequests.fromDate, to),
        ),
      ),
  ]);
  const out = new Map<string, { approved: number; requested: number }>();
  const get = (k: string) => out.get(k) ?? out.set(k, { approved: 0, requested: 0 }).get(k)!;
  for (const a of approved) {
    get(a.counterType).approved = Math.round((unitOf(a.counterType) === "days" ? Number(a.days) : Number(a.minutes) / 60) * 100) / 100;
  }
  for (const p of pending) {
    const u = get(p.counterType);
    u.requested = Math.round((u.requested + leaveAmount(p.days as LeaveDayAmount[], unitOf(p.counterType))) * 100) / 100;
  }
  return out;
}

/**
 * Overtime and short time of a year in hours: the difference (worked + leave −
 * planned) of every **approved** day, to the minute, plus and minus. Open days
 * do not count yet, so the balance only moves once HR or the employer approves.
 */
export async function approvedDifferenceHours(employeeId: string, year: number): Promise<number> {
  const approved = await db
    .select({ date: schema.timeDays.date })
    .from(schema.timeDays)
    .where(
      and(
        eq(schema.timeDays.employeeId, employeeId),
        gte(schema.timeDays.date, `${year}-01-01`),
        lte(schema.timeDays.date, `${year}-12-31`),
        sql`${schema.timeDays.approvedAt} IS NOT NULL`,
      ),
    );
  if (!approved.length) return 0;
  const dates = approved.map((a) => a.date).sort();
  const data = (await loadTimeData([employeeId], dates[0]!, dates[dates.length - 1]!)).get(employeeId)!;
  const minutes = computeDays(data, dates).reduce((s, d) => s + (d.approved ? d.diffMinutes : 0), 0);
  return Math.round((minutes / 60) * 100) / 100;
}

/** Every counter of an employee for a year: start balance, earned, requested, approved and remaining. */
export async function countersFor(employeeId: string, year: number): Promise<CounterDto[]> {
  const [rows, replacementDays, recuperation, usage, accrued, locked] = await Promise.all([
    db
      .select()
      .from(schema.employeeCounters)
      .where(and(eq(schema.employeeCounters.employeeId, employeeId), eq(schema.employeeCounters.year, year))),
    // A public holiday on a day off (weekend or no planning) becomes a replacement day.
    holidayReplacementDays(employeeId, year),
    // Overtime adds to recuperation, short time takes from it.
    approvedDifferenceHours(employeeId, year),
    counterUsage(employeeId, year),
    // Automatic monthly increases (for example one ADV day per month).
    accruedFor(employeeId, year),
    lockedFor(employeeId, year),
  ]);
  return COUNTER_TYPES.map((t) => {
    const openingBalance = rows.find((r) => r.counterType === t.key)?.openingBalance ?? 0;
    const paid = t.key === "paid_public_holiday";
    const earned = paid ? replacementDays.days.length : t.key === "recuperation" ? recuperation : 0;
    const { requested, approved } = usage.get(t.key) ?? { requested: 0, approved: 0 };
    return {
      type: t.key,
      label: t.label,
      payrollCode: t.payrollCode,
      countsAsWork: t.countsAsWork,
      unit: t.unit,
      year,
      openingBalance,
      earned,
      ...(paid ? { earnedDays: replacementDays.days, holidaysLinked: replacementDays.linked } : {}),
      requested,
      approved,
      accrued: accrued.get(t.key)?.total ?? 0,
      accruedMonths: accrued.get(t.key)?.months ?? [],
      locked: locked.get(t.key)?.amount ?? 0,
      nextRelease: locked.get(t.key)?.next ?? null,
      remaining: Math.round((openingBalance + earned + (accrued.get(t.key)?.total ?? 0) - approved) * 100) / 100,
    };
  });
}

/** Approved leave lines per employee and date, for the timesheet. */
export async function loadDayLeave(employeeIds: string[], from: string, to: string): Promise<Map<string, Map<string, DayLeaveDto[]>>> {
  const out = new Map<string, Map<string, DayLeaveDto[]>>();
  if (!employeeIds.length) return out;
  const rows = await db
    .select()
    .from(schema.leaveDays)
    .where(and(inArray(schema.leaveDays.employeeId, employeeIds), gte(schema.leaveDays.date, from), lte(schema.leaveDays.date, to)));
  for (const r of rows) {
    const byDate = out.get(r.employeeId) ?? out.set(r.employeeId, new Map()).get(r.employeeId)!;
    const list = byDate.get(r.date) ?? byDate.set(r.date, []).get(r.date)!;
    list.push({ counterType: r.counterType as CounterTypeKey, minutes: r.minutes, requestId: r.requestId });
  }
  return out;
}
