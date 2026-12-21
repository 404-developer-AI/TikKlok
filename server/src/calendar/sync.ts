/**
 * Writes leave requests and public holidays to the Microsoft 365 calendar
 * chosen per employee (`employees.calendar_id`).
 *
 * Leave: one all-day event per request, kept in step with its status.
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
  type UiLanguage,
} from "@tikklok/shared";
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { FastifyBaseLogger } from "fastify";
import { createEvent, deleteEvent, updateEvent, type CalendarEvent } from "../auth/graph.js";
import { db, schema } from "../db/index.js";
import { HttpError } from "../lib/errors.js";
import { translate, type MessageKey } from "../lib/messages.js";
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
type State = "pending" | "approved";

function leaveEvent(lang: UiLanguage, r: Request, state: State): CalendarEvent {
  let title =
    state === "pending" ? translate(lang, "calendarLeavePending") : translate(lang, "calendarLeaveApproved", { counter: counterName(lang, r.counterType) });
  if (r.portion === "half") title = translate(lang, "calendarHalfDay", { title });
  if (r.portion === "hours") {
    const minutes = (r.days as LeaveDayAmount[]).reduce((s, d) => s + d.minutes, 0);
    title = translate(lang, "calendarHours", { title, n: (minutes / 60).toLocaleString(localeOf(lang), { maximumFractionDigits: 2 }) });
  }
  return { subject: title, from: r.fromDate, to: r.toDate, showAs: state === "pending" ? "tentative" : "oof" };
}

/**
 * Brings the calendar event of one leave request in line with its status.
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

async function syncTake(r: Request): Promise<void> {
  const [existing] = await db.select().from(schema.calendarEvents).where(eq(schema.calendarEvents.leaveRequestId, r.id));
  const desired: State | null = r.status === "pending" || r.status === "approved" ? r.status : null;

  if (!desired) {
    if (!existing) return;
    try {
      if (existing.eventId) await deleteEvent(existing.mailbox, existing.eventId);
      await db.delete(schema.calendarEvents).where(eq(schema.calendarEvents.id, existing.id));
    } catch (err) {
      await db.update(schema.calendarEvents).set({ error: errorKey(err), updatedAt: new Date() }).where(eq(schema.calendarEvents.id, existing.id));
    }
    return;
  }

  if (existing?.eventId && existing.state === desired && !existing.error) return;
  const box = await mailboxOf(r.employeeId);
  if (!box) return;
  // Nothing new for an employee without a calendar, nor for leave that is over.
  if (!existing && (!box.calendarId || r.toDate < todayLocal())) return;
  const mailbox = existing?.mailbox ?? box.mailbox;
  const calendarId = existing?.eventId ? existing.calendarId : (box.calendarId ?? existing!.calendarId);
  const event = leaveEvent(box.language, r, desired);
  try {
    let eventId = existing?.eventId ?? null;
    // Deleted in Outlook in the meantime: make it again.
    if (eventId && !(await updateEvent(mailbox, eventId, event))) eventId = null;
    if (!eventId) eventId = await createEvent(mailbox, calendarId, event);
    await save(existing?.id, { employeeId: r.employeeId, leaveRequestId: r.id, mailbox, calendarId, eventId, state: desired, error: "" });
  } catch (err) {
    await save(existing?.id, {
      employeeId: r.employeeId,
      leaveRequestId: r.id,
      mailbox,
      calendarId,
      eventId: existing?.eventId ?? null,
      state: existing?.state ?? desired,
      error: errorKey(err),
    });
  }
}

async function save(
  id: string | undefined,
  v: { employeeId: string; leaveRequestId: string; mailbox: string; calendarId: string; eventId: string | null; state: string; error: string },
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
    SELECT r.id FROM leave_requests r
    JOIN employees e ON e.id = r.employee_id
    LEFT JOIN calendar_events c ON c.leave_request_id = r.id
    WHERE r.kind = 'take' ${only} AND (
      (c.id IS NULL AND e.calendar_id IS NOT NULL AND r.status IN ('pending', 'approved') AND r.to_date >= ${todayLocal()})
      OR (c.id IS NOT NULL AND (c.error <> '' OR c.state <> r.status))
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
