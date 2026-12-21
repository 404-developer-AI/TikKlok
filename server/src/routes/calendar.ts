/**
 * Microsoft 365 calendar: link a calendar to an employee
 * (`employees.calendar`) and sync public holidays on working days
 * (`employees.calendar.holidays`).
 */
import {
  CALENDAR_LIMITS,
  type CalendarOptionDto,
  type EmployeeCalendarDto,
  type HolidaySyncEmployeeDto,
  type HolidaySyncResultDto,
} from "@tikklok/shared";
import { and, eq, isNotNull, ne, sql } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { assertPermission, requirePermission } from "../auth/rbac.js";
import { listCalendars } from "../auth/graph.js";
import { holidaysToSync, mailboxOf, reconcile, syncHoliday } from "../calendar/sync.js";
import { db, schema } from "../db/index.js";
import { audit } from "../lib/audit.js";
import { HttpError, badRequest, notFound } from "../lib/errors.js";
import { tr, type MessageKey } from "../lib/messages.js";

const LINK = "employees.calendar";
const HOLIDAYS = "employees.calendar.holidays";
const IdParams = z.object({ id: z.uuid() });
const LinkBody = z.object({ calendarId: z.string().min(1).max(500).nullable() });
const SyncBody = z.object({
  items: z
    .array(z.object({ employeeId: z.uuid(), date: z.iso.date() }))
    .min(1)
    .max(CALENDAR_LIMITS.syncItems),
});

async function box(id: string) {
  const b = await mailboxOf(id);
  if (!b) throw notFound("employeeNotFound");
  return b;
}

async function writable(mailbox: string): Promise<CalendarOptionDto[]> {
  const list = await listCalendars(mailbox);
  return list
    .filter((c) => c.canEdit)
    .map((c) => ({ id: c.id, name: c.name, isDefault: c.isDefaultCalendar }))
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name));
}

export const calendarRoutes: FastifyPluginAsync = async (app) => {
  app.get("/api/employees/:id/calendar", { preHandler: requirePermission(LINK) }, async (req): Promise<EmployeeCalendarDto> => {
    await assertPermission(req.user!.id, LINK);
    const { id } = IdParams.parse(req.params);
    const b = await box(id);
    const [{ n }] = (await db
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.calendarEvents)
      .where(and(eq(schema.calendarEvents.employeeId, id), isNotNull(schema.calendarEvents.eventId)))) as [{ n: number }];
    const failed = await db
      .select({ error: schema.calendarEvents.error, count: sql<number>`count(*)::int` })
      .from(schema.calendarEvents)
      .where(and(eq(schema.calendarEvents.employeeId, id), ne(schema.calendarEvents.error, "")))
      .groupBy(schema.calendarEvents.error);
    return {
      mailbox: b.email,
      calendarId: b.calendarId,
      calendarName: b.calendarName,
      synced: n,
      failed: failed.map((f) => ({ message: tr(req, f.error as MessageKey), count: f.count })),
    };
  });

  // Reads the employee's calendars from Microsoft 365 (only those TikKlok may write to).
  app.get("/api/employees/:id/calendar/options", { preHandler: requirePermission(LINK) }, async (req): Promise<CalendarOptionDto[]> => {
    await assertPermission(req.user!.id, LINK);
    const { id } = IdParams.parse(req.params);
    return writable((await box(id)).mailbox);
  });

  app.put("/api/employees/:id/calendar", { preHandler: requirePermission(LINK) }, async (req) => {
    await assertPermission(req.user!.id, LINK);
    const { id } = IdParams.parse(req.params);
    const { calendarId } = LinkBody.parse(req.body);
    const b = await box(id);
    let name = "";
    if (calendarId) {
      const chosen = (await writable(b.mailbox)).find((c) => c.id === calendarId);
      if (!chosen) throw badRequest("calendarNotOffered");
      name = chosen.name;
    }
    await db.update(schema.employees).set({ calendarId, calendarName: name, updatedAt: new Date() }).where(eq(schema.employees.id, id));
    await audit(req, "employee.calendar_changed", { type: "employee", id }, {
      before: { calendar: b.calendarId ? b.calendarName : null },
      after: { calendar: calendarId ? name : null },
    });
    // Requests that are still to come go to the new calendar right away.
    if (calendarId) void reconcile(id, req.log).catch((err) => req.log.error({ err }, "Calendar sync failed"));
    return { ok: true, calendarName: name };
  });

  app.get("/api/calendar/holidays", { preHandler: requirePermission(HOLIDAYS) }, async (req): Promise<HolidaySyncEmployeeDto[]> => {
    await assertPermission(req.user!.id, HOLIDAYS);
    return holidaysToSync();
  });

  app.post("/api/calendar/holidays/sync", { preHandler: requirePermission(HOLIDAYS) }, async (req): Promise<HolidaySyncResultDto> => {
    await assertPermission(req.user!.id, HOLIDAYS);
    const { items } = SyncBody.parse(req.body);
    const employeeIds = [...new Set(items.map((i) => i.employeeId))];
    // Only what the list offers: a working day of the employee, not synced yet.
    const open = new Map((await holidaysToSync(employeeIds)).map((e) => [e.employeeId, new Map(e.holidays.map((h) => [h.date, h.name]))]));
    const result: HolidaySyncResultDto = { synced: 0, failed: [] };
    const done = new Map<string, string[]>();
    for (const employeeId of employeeIds) {
      const b = await mailboxOf(employeeId);
      for (const { date } of items.filter((i) => i.employeeId === employeeId)) {
        const name = open.get(employeeId)?.get(date);
        try {
          if (!b || !name) throw badRequest("calendarHolidayUnknown");
          await syncHoliday(b, date, name);
          result.synced++;
          done.set(employeeId, [...(done.get(employeeId) ?? []), date]);
        } catch (err) {
          const key: MessageKey = err instanceof HttpError ? err.key : "graphError";
          if (!(err instanceof HttpError)) req.log.error({ err }, "Holiday sync failed");
          result.failed.push({ employeeId, date, message: tr(req, key) });
        }
      }
    }
    for (const [employeeId, dates] of done) {
      await audit(req, "employee.calendar_holidays_synced", { type: "employee", id: employeeId }, { dates });
    }
    return result;
  });
};
