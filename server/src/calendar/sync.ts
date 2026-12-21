/**
 * Writes leave requests and public holidays to the Microsoft 365 calendar
 * chosen per employee (`employees.calendar_id`).
 *
 * Leave: one event per working day of a request, at the planned time it
 * covers (the whole planned day, the morning or afternoon blocks, or the
 * hours asked for), kept in step with its status.
 * Pending → "Reserved: leave requested" (tentative), approved → "Leave /
 * counter" (out of office), refused / withdrawn / cancelled → removed. Titles
 * are in the employee's language. No category is set, so Outlook uses its
 * default color. Syncing happens after the change is saved and never makes it
 * fail; what could not be written is retried by a job every 10 minutes.
 *
 * Public holidays: only on request (dashboard), one event per holiday on a
 * working day of the employee.
 */
import {
  COUNTER_LABELS_NL,
  COUNTER_TYPES,
  isUiLanguage,
  localeOf,
  type HolidaySyncEmployeeDto,
  type LeaveDayAmount,
  type LeavePortion,
  type UiLanguage,
} from "@tikklok/shared";
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { FastifyBaseLogger } from "fastify";
import { createEvent, deleteEvent, updateEvent, type CalendarEvent } from "../auth/graph.js";
import { db, schema } from "../db/index.js";
import { HttpError } from "../lib/errors.js";
import { translate, type MessageKey } from "../lib/messages.js";
import { leaveSpanOn, partOfRequest, plannedBlocks } from "../leave/model.js";
import { blocksFor, loadAssignments, loadHolidays, todayLocal } from "../time/model.js";

export interface Mailbox {
  employeeId: string;
  /** Entra object id, or the e-mail address for a local account. */
  mailbox: string;
  email: string;
  displayName: string;
  language: UiLanguage;
  calendarId: string | null;
  calendarName: string;
}

export async function mailboxOf(employeeId: string): Promise<Mailbox | null> {
  const [r] = await db
    .select({
      employeeId: schema.employees.id,
      calendarId: schema.employees.calendarId,
      calendarName: schema.employees.calendarName,
      email: schema.users.email,
      displayName: schema.users.displayName,
      objectId: schema.users.entraObjectId,
      language: schema.users.uiLanguage,
    })
    .from(schema.employees)
    .innerJoin(schema.users, eq(schema.users.id, schema.employees.userId))
    .where(eq(schema.employees.id, employeeId));
  if (!r) return null;
  return {
    employeeId: r.employeeId,
    mailbox: r.objectId || r.email,
    email: r.email,
    displayName: r.displayName,
    language: isUiLanguage(r.language) ? r.language : "en",
    calendarId: r.calendarId,
    calendarName: r.calendarName,
  };
}

function errorKey(err: unknown): MessageKey {
  return err instanceof HttpError ? err.key : "graphError";
}

function counterName(lang: UiLanguage, key: string): string {
  const c = COUNTER_TYPES.find((x) => x.key === key);
  if (!c) return key;
  return lang === "nl" ? COUNTER_LABELS_NL[c.key] : c.label;
}

type Request = typeof schema.leaveRequests.$inferSelect;
type Row = typeof schema.calendarEvents.$inferSelect;
type State = "pending" | "approved";

/** One working day of a request with the time it covers (null = all day). */
interface DayPlan {
  date: string;
  start: string | null;
  end: string | null;
}

/** The working days of a request, each with the planned time the leave covers. */
async function dayPlans(r: Request): Promise<DayPlan[]> {
  const dates = (r.days as LeaveDayAmount[]).filter((d) => d.minutes > 0).map((d) => d.date);
  const blocks = await plannedBlocks(r.employeeId, r.fromDate, r.toDate);
  const part = partOfRequest(r);
  return dates.map((date) => {
    const span = leaveSpanOn(blocks.get(date) ?? [], r.portion as LeavePortion, part);
    return { date, start: span?.start ?? null, end: span?.end ?? null };
  });
}

function leaveEvent(lang: UiLanguage, r: Request, state: State, day: DayPlan): CalendarEvent {
  let title =
    state === "pending" ? translate(lang, "calendarLeavePending") : translate(lang, "calendarLeaveApproved", { counter: counterName(lang, r.counterType) });
  // Without times (no planning, or a request from before 0.7) the title says how much.
  if (!day.start && r.portion === "half") title = translate(lang, "calendarHalfDay", { title });
  if (!day.start && r.portion === "hours") {
    const minutes = (r.days as LeaveDayAmount[]).reduce((s, d) => s + d.minutes, 0);
    title = translate(lang, "calendarHours", { title, n: (minutes / 60).toLocaleString(localeOf(lang), { maximumFractionDigits: 2 }) });
  }
  return { subject: title, from: day.date, to: day.date, start: day.start, end: day.end, showAs: state === "pending" ? "tentative" : "oof" };
}

/**
 * Brings the calendar events of one leave request in line with its status.
 * A cancellation request leads to the request it cancels. Throws nothing.
 */
export async function syncLeaveRequest(requestId: string, log?: FastifyBaseLogger): Promise<void> {
  try {
    const [r0] = await db.select().from(schema.leaveRequests).where(eq(schema.leaveRequests.id, requestId));
    if (!r0) return;
    const r = r0.kind === "cancel" && r0.cancelsId ? (await db.select().from(schema.leaveRequests).where(eq(schema.leaveRequests.id, r0.cancelsId)))[0] : r0;
    if (!r || r.kind !== "take") return;
    await syncTake(r);
  } catch (err) {
    log?.error({ err, requestId }, "Calendar sync failed");
  }
}

async function remove(row: Row): Promise<void> {
  try {
    if (row.eventId) await deleteEvent(row.mailbox, row.eventId);
    await db.delete(schema.calendarEvents).where(eq(schema.calendarEvents.id, row.id));
  } catch (err) {
    await db.update(schema.calendarEvents).set({ error: errorKey(err), updatedAt: new Date() }).where(eq(schema.calendarEvents.id, row.id));
  }
}

/** One event per working day of the request; days that no longer belong to it are removed. */
async function syncTake(r: Request): Promise<void> {
  const existing = await db.select().from(schema.calendarEvents).where(eq(schema.calendarEvents.leaveRequestId, r.id));
  const desired: State | null = r.status === "pending" || r.status === "approved" ? r.status : null;
  if (!desired) {
    for (const row of existing) await remove(row);
    return;
  }

  const box = await mailboxOf(r.employeeId);
  if (!box) return;
  // Nothing new for an employee without a calendar, nor for leave that is over.
  if (!existing.length && (!box.calendarId || r.toDate < todayLocal())) return;
  const calendarId = box.calendarId ?? existing[0]?.calendarId;
  if (!calendarId) return;
  const mailbox = existing[0]?.mailbox ?? box.mailbox;
  const plans = await dayPlans(r);

  // Days that are no longer part of it, and all-day events from before 0.7.
  for (const row of existing.filter((e) => !plans.some((p) => p.date === e.leaveDate))) await remove(row);

  for (const day of plans) {
    const row = existing.find((e) => e.leaveDate === day.date);
    if (row?.eventId && row.state === desired && !row.error && row.startTime === day.start && row.endTime === day.end) continue;
    const event = leaveEvent(box.language, r, desired, day);
    const base = {
      employeeId: r.employeeId,
      leaveRequestId: r.id,
      leaveDate: day.date,
      mailbox: row?.mailbox ?? mailbox,
      calendarId: row?.eventId ? row.calendarId : calendarId,
    };
    try {
      let eventId = row?.eventId ?? null;
      // Deleted in Outlook in the meantime: make it again.
      if (eventId && !(await updateEvent(base.mailbox, eventId, event))) eventId = null;
      if (!eventId) eventId = await createEvent(base.mailbox, base.calendarId, event);
      await save(row?.id, { ...base, eventId, state: desired, startTime: day.start, endTime: day.end, error: "" });
    } catch (err) {
      await save(row?.id, {
        ...base,
        eventId: row?.eventId ?? null,
        state: row?.state ?? desired,
        startTime: row?.startTime ?? null,
        endTime: row?.endTime ?? null,
        error: errorKey(err),
      });
    }
  }
}

async function save(
  id: string | undefined,
  v: {
    employeeId: string;
    leaveRequestId: string;
    leaveDate: string;
    mailbox: string;
    calendarId: string;
    eventId: string | null;
    state: string;
    startTime: string | null;
    endTime: string | null;
    error: string;
  },
) {
  if (id) await db.update(schema.calendarEvents).set({ ...v, updatedAt: new Date() }).where(eq(schema.calendarEvents.id, id));
  else await db.insert(schema.calendarEvents).values({ ...v, kind: "leave" }).onConflictDoNothing();
}

/** Starts a sync in the background (after a request was saved). */
export function queueLeaveSync(log: FastifyBaseLogger, requestId: string): void {
  void syncLeaveRequest(requestId, log);
}

/**
 * Leave requests whose calendar event is missing, out of step or failed.
 * `employeeId` limits it to one employee (right after linking a calendar).
 */
async function requestsToSync(employeeId?: string): Promise<string[]> {
  const only = employeeId ? sql`AND r.employee_id = ${employeeId}` : sql``;
  const res = await db.execute<{ id: string }>(sql`
    SELECT DISTINCT r.id, r.created_at FROM leave_requests r
    JOIN employees e ON e.id = r.employee_id
    LEFT JOIN calendar_events c ON c.leave_request_id = r.id
    WHERE r.kind = 'take' ${only} AND (
      (c.id IS NULL AND e.calendar_id IS NOT NULL AND r.status IN ('pending', 'approved') AND r.to_date >= ${todayLocal()})
      OR (c.id IS NOT NULL AND (c.error <> '' OR c.state <> r.status OR c.leave_date IS NULL))
    )
    ORDER BY r.created_at LIMIT 200`);
  return res.rows.map((x) => x.id);
}

export async function reconcile(employeeId?: string, log?: FastifyBaseLogger): Promise<number> {
  const ids = await requestsToSync(employeeId);
  for (const id of ids) await syncLeaveRequest(id, log);
  return ids.length;
}

export function startCalendarSync(log: FastifyBaseLogger): void {
  const tick = () =>
    void reconcile(undefined, log)
      .then((n) => n > 0 && log.info({ requests: n }, "Calendar sync retried"))
      .catch((err) => log.error({ err }, "Calendar sync job failed"));
  setTimeout(tick, 20_000).unref();
  setInterval(tick, 600_000).unref();
}

// --- Public holidays -----------------------------------------------------------

/**
 * Public holidays from today up to the end of next year that fall on a
 * working day (planned time) of employees with a linked calendar, and are
 * not in their calendar yet.
 */
export async function holidaysToSync(employeeIds?: string[]): Promise<HolidaySyncEmployeeDto[]> {
  const people = await db
    .select({ id: schema.employees.id, calendarName: schema.employees.calendarName, displayName: schema.users.displayName })
    .from(schema.employees)
    .innerJoin(schema.users, eq(schema.users.id, schema.employees.userId))
    .where(and(isNotNull(schema.employees.calendarId), employeeIds ? inArray(schema.employees.id, employeeIds) : undefined))
    .orderBy(schema.users.displayName);
  if (!people.length) return [];
  const today = todayLocal();
  const year = Number(today.slice(0, 4));
  const ids = people.map((p) => p.id);
  const [holidays, assignments, synced] = await Promise.all([
    loadHolidays(ids, [year, year + 1]),
    loadAssignments(ids, today, `${year + 1}-12-31`),
    db
      .select({ employeeId: schema.calendarEvents.employeeId, date: schema.calendarEvents.holidayDate })
      .from(schema.calendarEvents)
      .where(and(eq(schema.calendarEvents.kind, "holiday"), inArray(schema.calendarEvents.employeeId, ids))),
  ]);
  const done = new Set(synced.map((s) => `${s.employeeId}|${s.date}`));
  const out: HolidaySyncEmployeeDto[] = [];
  for (const p of people) {
    const list = assignments.get(p.id) ?? [];
    const days = [...(holidays.get(p.id) ?? new Map<string, string>()).entries()]
      .filter(([date]) => date >= today && blocksFor(list, date).length > 0 && !done.has(`${p.id}|${date}`))
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, name]) => ({ date, name }));
    if (days.length) out.push({ employeeId: p.id, displayName: p.displayName, calendarName: p.calendarName, holidays: days });
  }
  return out;
}

/** Writes one public holiday to an employee's calendar. Throws an HttpError on failure. */
export async function syncHoliday(box: Mailbox, date: string, name: string): Promise<void> {
  if (!box.calendarId) throw new HttpError(409, "calendar_not_linked", "calendarNotLinked");
  const eventId = await createEvent(box.mailbox, box.calendarId, { subject: name, from: date, to: date, showAs: "oof" });
  const inserted = await db
    .insert(schema.calendarEvents)
    .values({
      employeeId: box.employeeId,
      kind: "holiday",
      holidayDate: date,
      holidayName: name,
      mailbox: box.mailbox,
      calendarId: box.calendarId,
      eventId,
      state: "holiday",
    })
    .onConflictDoNothing()
    .returning({ id: schema.calendarEvents.id });
  // Synced twice at the same moment: keep one event.
  if (!inserted.length) await deleteEvent(box.mailbox, eventId).catch(() => undefined);
}
