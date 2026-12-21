/**
 * Time clock and timesheets. An employee clocks in and out and may correct the
 * calculated start, end and break of open days; HR or the employer approves.
 */
import {
  MISSED_CLOCK_OUT_DAYS,
  BREAK_QUESTION_MARGIN_MINUTES,
  TIME_LIMITS,
  blockMinutes,
  datesOfMonth,
  isTimeOfDay,
  localParts,
  minutesOf,
  type BreakQuestion,
  type ClockStateDto,
  type TimeDayDto,
  type TimesheetDto,
  type TimesheetSummaryDto,
} from "@tikklok/shared";
import { and, asc, desc, eq, gte, inArray, isNotNull, or, sql } from "drizzle-orm";
import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import { z } from "zod";
import { assertPermission, getAccess, requireAuth, requirePermission } from "../auth/rbac.js";
import { db, schema } from "../db/index.js";
import { audit } from "../lib/audit.js";
import { badRequest, conflict, forbidden, HttpError, notFound } from "../lib/errors.js";
import { normalizeIp } from "../security/ip.js";
import { blocksFor, computeDays, loadAssignments, loadHolidays, loadTimeData, todayLocal } from "../time/model.js";

const Month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "monthInvalid");
const IsoDate = z.iso.date("dateInvalid");
const hhmm = z.string().refine(isTimeOfDay, "timeInvalid");

const ClockBody = z.object({
  action: z.enum(["in", "out"]),
  /** The answer to the break question, in minutes. */
  breakMinutes: z.number().int().min(0).max(TIME_LIMITS.breakMinutesMax).optional(),
});

const DayBody = z.object({
  calcStart: hhmm.nullable(),
  calcEnd: hhmm.nullable(),
  /** null = back to the rule. */
  breakMinutes: z.number().int().min(0, "breakRange").max(TIME_LIMITS.breakMinutesMax, "breakRange").nullable(),
  note: z.string().trim().max(TIME_LIMITS.noteLength),
});

const DatesBody = z.object({ dates: z.array(IsoDate).min(1).max(31) });
const MonthBody = z.object({ month: Month });

async function employeeOfUser(userId: string) {
  const [e] = await db.select({ id: schema.employees.id }).from(schema.employees).where(eq(schema.employees.userId, userId));
  return e?.id ?? null;
}

async function employeeName(id: string) {
  const [e] = await db
    .select({ id: schema.employees.id, name: schema.users.displayName, userId: schema.employees.userId })
    .from(schema.employees)
    .innerJoin(schema.users, eq(schema.users.id, schema.employees.userId))
    .where(eq(schema.employees.id, id));
  if (!e) throw notFound("employeeNotFound");
  return e;
}

/** Who may do what with the timesheet of an employee. */
async function rightsOn(req: FastifyRequest, employeeId: string) {
  const access = await getAccess(req.user!.id);
  const own = (await employeeOfUser(req.user!.id)) === employeeId;
  return {
    own,
    view: access.permissions.has("time.view") || (own && access.permissions.has("time.clock")),
    edit: access.permissions.has("time.edit") || (own && access.permissions.has("time.clock")),
    // Nobody approves their own hours.
    approve: access.permissions.has("time.approve") && !own,
    managerEdit: access.permissions.has("time.edit") && !own,
    // Own leave goes through a request, never through the day correction.
    editLeave: access.permissions.has("leave.edit") && !own,
  };
}

function totalsOf(days: TimeDayDto[]): TimesheetDto["totals"] {
  const relevant = days.filter((d) => d.planned.minutes > 0 || d.workedMinutes > 0 || d.punches.length > 0 || d.leaveMinutes > 0);
  return {
    plannedMinutes: days.reduce((s, d) => s + d.planned.minutes, 0),
    workedMinutes: days.reduce((s, d) => s + d.workedMinutes, 0),
    leaveMinutes: days.reduce((s, d) => s + d.leaveMinutes, 0),
    diffMinutes: days.reduce((s, d) => s + d.diffMinutes, 0),
    days: relevant.length,
    approvedDays: relevant.filter((d) => d.approved).length,
    issueDays: days.filter((d) => d.issues.length > 0).length,
  };
}

async function timesheet(req: FastifyRequest, employeeId: string, month: string): Promise<TimesheetDto> {
  const rights = await rightsOn(req, employeeId);
  if (!rights.view) throw forbidden();
  const e = await employeeName(employeeId);
  const dates = datesOfMonth(month);
  const data = (await loadTimeData([employeeId], dates[0]!, dates[dates.length - 1]!)).get(employeeId)!;
  const days = computeDays(data, dates);
  return {
    employeeId,
    displayName: e.name,
    month,
    days,
    totals: totalsOf(days),
    canEdit: rights.edit,
    canApprove: rights.approve,
    canEditLeave: rights.editLeave,
  };
}

/** A past day, or today once the employee has clocked out (the clock is not open). */
function dayIsOver(d: TimeDayDto, today: string): boolean {
  if (d.date < today) return true;
  return d.date === today && d.punches.length > 0 && d.punches[d.punches.length - 1]!.kind === "out";
}

async function clockState(employeeId: string): Promise<ClockStateDto> {
  const today = todayLocal();
  const recent = await db
    .select()
    .from(schema.timePunches)
    .where(eq(schema.timePunches.employeeId, employeeId))
    .orderBy(desc(schema.timePunches.at))
    .limit(20);
  const todays = recent.filter((p) => localParts(p.at).date === today).reverse();
  const last = todays[todays.length - 1];
  return {
    employeeId,
    clockedIn: last?.kind === "in",
    since: last?.kind === "in" ? last.at.toISOString() : null,
    today: todays.map((p) => ({ id: p.id, kind: p.kind as "in" | "out", at: p.at.toISOString(), time: localParts(p.at).time, auto: p.auto })),
    missedClockOut: await missedClockOuts(employeeId),
  };
}

/** Recent days the clock closed automatically and nobody filled in the end time yet. */
async function missedClockOuts(employeeId: string): Promise<string[]> {
  const since = new Date(Date.now() - MISSED_CLOCK_OUT_DAYS * 86_400_000);
  const autos = await db
    .select({ at: schema.timePunches.at })
    .from(schema.timePunches)
    .where(and(eq(schema.timePunches.employeeId, employeeId), eq(schema.timePunches.auto, true), gte(schema.timePunches.at, since)));
  const dates = [...new Set(autos.map((p) => localParts(p.at).date))];
  if (!dates.length) return [];
  const done = await db
    .select({ date: schema.timeDays.date })
    .from(schema.timeDays)
    .where(
      and(
        eq(schema.timeDays.employeeId, employeeId),
        inArray(schema.timeDays.date, dates),
        or(isNotNull(schema.timeDays.calcEnd), isNotNull(schema.timeDays.approvedAt)),
      ),
    );
  const resolved = new Set(done.map((d) => d.date));
  return dates.filter((d) => !resolved.has(d)).sort();
}

export const timeRoutes: FastifyPluginAsync = async (app) => {
  // --- Clock ----------------------------------------------------------------

  app.get("/api/time/clock", { preHandler: requireAuth }, async (req): Promise<ClockStateDto> => {
    const access = await getAccess(req.user!.id);
    const employeeId = access.permissions.has("time.clock") ? await employeeOfUser(req.user!.id) : null;
    if (!employeeId) return { employeeId: null, clockedIn: false, since: null, today: [], missedClockOut: [] };
    return clockState(employeeId);
  });

  app.post("/api/time/clock", { preHandler: requirePermission("time.clock") }, async (req): Promise<ClockStateDto> => {
    await assertPermission(req.user!.id, "time.clock");
    const body = ClockBody.parse(req.body);
    const employeeId = await employeeOfUser(req.user!.id);
    if (!employeeId) throw forbidden("notAnEmployee");
    const state = await clockState(employeeId);
    // The button the user saw must still match the state (two tabs, a double tap).
    if ((body.action === "in") === state.clockedIn) throw conflict("clockStateChanged", "clock_state_changed");

    const now = new Date();
    const { date } = localParts(now);
    if (body.action === "out") {
      // A half day (one planned block) that ran long: ask whether there was a break.
      const assignments = (await loadAssignments([employeeId], date, date)).get(employeeId) ?? [];
      const holidays = (await loadHolidays([employeeId], [Number(date.slice(0, 4))])).get(employeeId);
      const blocks = holidays?.has(date) ? [] : blocksFor(assignments, date);
      const firstIn = state.today.find((p) => p.kind === "in");
      const hadGap = state.today.some((p, i) => i > 0 && p.kind === "in" && state.today[i - 1]!.kind === "out");
      if (blocks.length === 1 && firstIn && !hadGap && body.breakMinutes === undefined) {
        const plannedMinutes = blockMinutes(blocks);
        const spanMinutes = Math.round((now.getTime() - new Date(firstIn.at).getTime()) / 60_000);
        if (spanMinutes > plannedMinutes + BREAK_QUESTION_MARGIN_MINUTES) {
          const question: BreakQuestion = { plannedMinutes, spanMinutes };
          throw new HttpError(409, "break_question", "breakQuestion", undefined, { question });
        }
      }
      if (body.breakMinutes !== undefined) {
        const [row] = await db
          .select()
          .from(schema.timeDays)
          .where(and(eq(schema.timeDays.employeeId, employeeId), eq(schema.timeDays.date, date)));
        if (row?.approvedAt) throw conflict("dayApproved", "day_approved");
        await db
          .insert(schema.timeDays)
          .values({ employeeId, date, breakMinutes: body.breakMinutes, breakSource: "employee", updatedBy: req.user!.id })
          .onConflictDoUpdate({
            target: [schema.timeDays.employeeId, schema.timeDays.date],
            set: { breakMinutes: body.breakMinutes, breakSource: "employee", updatedBy: req.user!.id, updatedAt: now },
          });
      }
    }
    await db.transaction(async (tx) => {
      // Same lock as the automatic clock-out, so both cannot close the clock at once.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${employeeId}))`);
      const [last] = await tx
        .select({ kind: schema.timePunches.kind, at: schema.timePunches.at })
        .from(schema.timePunches)
        .where(eq(schema.timePunches.employeeId, employeeId))
        .orderBy(desc(schema.timePunches.at))
        .limit(1);
      const openNow = last?.kind === "in" && localParts(last.at).date === date;
      if ((body.action === "in") === openNow) throw conflict("clockStateChanged", "clock_state_changed");
      await tx.insert(schema.timePunches).values({ employeeId, at: now, kind: body.action, ip: normalizeIp(req.ip) });
    });
    return clockState(employeeId);
  });

  // --- Timesheets -----------------------------------------------------------

  app.get("/api/time/me", { preHandler: requirePermission("time.clock") }, async (req) => {
    const employeeId = await employeeOfUser(req.user!.id);
    return { employeeId };
  });

  app.get("/api/time/summary", { preHandler: requirePermission("time.view") }, async (req): Promise<TimesheetSummaryDto[]> => {
    await assertPermission(req.user!.id, "time.view");
    const { month } = z.object({ month: Month }).parse(req.query);
    const people = await db
      .select({ id: schema.employees.id, name: schema.users.displayName, department: schema.employees.department })
      .from(schema.employees)
      .innerJoin(schema.users, eq(schema.users.id, schema.employees.userId))
      .orderBy(asc(schema.users.displayName));
    const dates = datesOfMonth(month);
    const all = await loadTimeData(people.map((p) => p.id), dates[0]!, dates[dates.length - 1]!);
    return people.map((p) => {
      const t = totalsOf(computeDays(all.get(p.id)!, dates));
      return {
        employeeId: p.id,
        displayName: p.name,
        department: p.department,
        plannedMinutes: t.plannedMinutes,
        workedMinutes: t.workedMinutes,
        leaveMinutes: t.leaveMinutes,
        diffMinutes: t.diffMinutes,
        days: t.days,
        approvedDays: t.approvedDays,
        issueDays: t.issueDays,
      };
    });
  });

  app.get("/api/time/employees/:id/:month", { preHandler: requireAuth }, async (req): Promise<TimesheetDto> => {
    const { id, month } = z.object({ id: z.uuid(), month: Month }).parse(req.params);
    return timesheet(req, id, month);
  });

  // Correct the calculation of an open day (own day with time.clock, anyone's with time.edit).
  app.put("/api/time/employees/:id/days/:date", { preHandler: requireAuth }, async (req) => {
    const { id, date } = z.object({ id: z.uuid(), date: IsoDate }).parse(req.params);
    const rights = await rightsOn(req, id);
    if (!rights.edit) throw forbidden();
    await assertPermission(req.user!.id, rights.managerEdit ? "time.edit" : "time.clock");
    const body = DayBody.parse(req.body);
    if (body.calcStart && body.calcEnd && minutesOf(body.calcEnd) <= minutesOf(body.calcStart)) throw badRequest("endBeforeStartTime");
    if (date > todayLocal()) throw badRequest("dayInFuture");

    const T = schema.timeDays;
    const [before] = await db.select().from(T).where(and(eq(T.employeeId, id), eq(T.date, date)));
    if (before?.approvedAt) throw conflict("dayApproved", "day_approved");
    const values = {
      calcStart: body.calcStart,
      calcEnd: body.calcEnd,
      breakMinutes: body.breakMinutes,
      breakSource: body.breakMinutes === null ? null : rights.managerEdit ? "manager" : "employee",
      note: body.note,
      updatedBy: req.user!.id,
      updatedAt: new Date(),
    };
    await db.insert(T).values({ employeeId: id, date, ...values }).onConflictDoUpdate({ target: [T.employeeId, T.date], set: values });
    const pick = (r: typeof before) =>
      r ? { calcStart: r.calcStart, calcEnd: r.calcEnd, breakMinutes: r.breakMinutes, note: r.note } : null;
    await audit(req, "time.day_changed", { type: "employee", id }, {
      date,
      before: pick(before),
      after: { calcStart: body.calcStart, calcEnd: body.calcEnd, breakMinutes: body.breakMinutes, note: body.note },
    });
    return { ok: true };
  });

  async function approve(req: FastifyRequest, employeeId: string, dates: string[]): Promise<number> {
    const T = schema.timeDays;
    const now = new Date();
    if (!dates.length) return 0;
    // Freeze the clock-rule result, so a later rule change never moves an approved day.
    const sorted = [...dates].sort();
    const data = (await loadTimeData([employeeId], sorted[0]!, sorted[sorted.length - 1]!)).get(employeeId)!;
    const computed = new Map(computeDays(data, sorted).map((d) => [d.date, d]));
    for (const date of dates) {
      const frozen = { calcFrozen: true, frozenStart: computed.get(date)?.ruleStart ?? null, frozenEnd: computed.get(date)?.ruleEnd ?? null };
      await db
        .insert(T)
        .values({ employeeId, date, approvedAt: now, approvedBy: req.user!.id, updatedBy: req.user!.id, ...frozen })
        .onConflictDoUpdate({ target: [T.employeeId, T.date], set: { approvedAt: now, approvedBy: req.user!.id, updatedAt: now, ...frozen } });
    }
    if (dates.length) await audit(req, "time.days_approved", { type: "employee", id: employeeId }, { dates });
    return dates.length;
  }

  app.post("/api/time/employees/:id/approve", { preHandler: requirePermission("time.approve") }, async (req) => {
    await assertPermission(req.user!.id, "time.approve");
    const { id } = z.object({ id: z.uuid() }).parse(req.params);
    if (!(await rightsOn(req, id)).approve) throw forbidden("approveOwn");
    const { dates } = DatesBody.parse(req.body);
    const today = todayLocal();
    if (dates.some((d) => d > today)) throw badRequest("dayInFuture");
    if (dates.includes(today)) {
      const sheet = await timesheet(req, id, today.slice(0, 7));
      if (!dayIsOver(sheet.days.find((d) => d.date === today)!, today)) throw badRequest("dayNotOver");
    }
    return { ok: true, approved: await approve(req, id, [...new Set(dates)]) };
  });

  // Approve every past day of a month that has hours or planning and no open issue.
  app.post("/api/time/employees/:id/approve-month", { preHandler: requirePermission("time.approve") }, async (req) => {
    await assertPermission(req.user!.id, "time.approve");
    const { id } = z.object({ id: z.uuid() }).parse(req.params);
    if (!(await rightsOn(req, id)).approve) throw forbidden("approveOwn");
    const { month } = MonthBody.parse(req.body);
    const sheet = await timesheet(req, id, month);
    const today = todayLocal();
    const candidates = sheet.days.filter(
      (d) => dayIsOver(d, today) && !d.approved && (d.planned.minutes > 0 || d.workedMinutes > 0 || d.punches.length > 0 || d.leaveMinutes > 0),
    );
    const ready = candidates.filter((d) => d.issues.length === 0).map((d) => d.date);
    return { ok: true, approved: await approve(req, id, ready), skipped: candidates.length - ready.length };
  });

  app.post("/api/time/employees/:id/reopen", { preHandler: requirePermission("time.approve") }, async (req) => {
    await assertPermission(req.user!.id, "time.approve");
    const { id } = z.object({ id: z.uuid() }).parse(req.params);
    if (!(await rightsOn(req, id)).approve) throw forbidden("approveOwn");
    const { dates } = DatesBody.parse(req.body);
    const T = schema.timeDays;
    const reopened = await db
      .update(T)
      .set({ approvedAt: null, approvedBy: null, calcFrozen: false, frozenStart: null, frozenEnd: null, updatedBy: req.user!.id, updatedAt: new Date() })
      .where(and(eq(T.employeeId, id), inArray(T.date, dates), isNotNull(T.approvedAt)))
      .returning({ date: T.date });
    if (reopened.length) await audit(req, "time.days_reopened", { type: "employee", id }, { dates: reopened.map((r) => r.date) });
    return { ok: true, reopened: reopened.length };
  });
};
