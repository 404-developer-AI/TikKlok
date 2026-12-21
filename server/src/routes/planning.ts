/**
 * Planning: schedule templates, public holiday templates (with a fetch of the
 * Belgian public holidays) and linking templates to employees.
 */
import {
  PLANNING_LIMITS as L,
  WEEKDAYS,
  isTimeOfDay,
  minutesOf,
  weeklyMinutes,
  type EmployeePlanningDto,
  type Holiday,
  type HolidaySyncResult,
  type HolidayTemplateDto,
  type ScheduleTemplateDto,
  type TimeClockSettings,
  type WeekPlan,
} from "@tikklok/shared";
import { and, asc, count, desc, eq, gte, inArray, isNull, lt, or } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { assertPermission, requirePermission } from "../auth/rbac.js";
import { db, schema } from "../db/index.js";
import { audit } from "../lib/audit.js";
import { badRequest, conflict, HttpError, notFound } from "../lib/errors.js";
import { getSetting, setSetting } from "../lib/settings.js";
import { languageOf } from "../lib/messages.js";

const IdParams = z.object({ id: z.uuid() });
const isoDate = z.iso.date("dateInvalid");
const year = z.number().int().min(2000, "yearRange").max(2100, "yearRange");

const Block = z.object({
  start: z.string().refine(isTimeOfDay, "timeInvalid"),
  end: z.string().refine(isTimeOfDay, "timeInvalid"),
});

const Week = z.object(
  Object.fromEntries(WEEKDAYS.map((d) => [String(d), z.array(Block).max(L.blocksPerDay, "tooManyBlocks")])) as Record<
    string,
    z.ZodArray<typeof Block>
  >,
);

const ScheduleBody = z.object({
  name: z.string().trim().min(1, "templateNameRequired").max(L.nameLength),
  week: Week,
});

const HolidayBody = z.object({
  name: z.string().trim().min(1, "templateNameRequired").max(L.nameLength),
  year,
  holidays: z
    .array(z.object({ date: isoDate, name: z.string().trim().min(1, "holidayNameRequired").max(L.holidayNameLength) }))
    .max(L.holidaysPerTemplate),
});

const LinkSchedule = z.object({
  employeeIds: z.array(z.uuid()).min(1, "pickEmployees").max(500),
  templateId: z.uuid(),
  validFrom: isoDate,
});

const LinkHolidays = z.object({
  employeeIds: z.array(z.uuid()).min(1, "pickEmployees").max(500),
  templateId: z.uuid(),
});

/** Sorts each day's blocks and checks they are in order and do not overlap. */
function cleanWeek(raw: Record<string, { start: string; end: string }[]>): WeekPlan {
  const week = {} as WeekPlan;
  for (const d of WEEKDAYS) {
    const blocks = [...(raw[String(d)] ?? [])].sort((a, b) => minutesOf(a.start) - minutesOf(b.start));
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i]!;
      if (minutesOf(b.end) <= minutesOf(b.start)) throw badRequest("blockEndBeforeStart", { start: b.start, end: b.end });
      if (i > 0 && minutesOf(b.start) < minutesOf(blocks[i - 1]!.end)) throw badRequest("blocksOverlap");
    }
    week[d] = blocks.map((b) => ({ start: b.start, end: b.end }));
  }
  return week;
}

function cleanHolidays(list: Holiday[], forYear: number): Holiday[] {
  const seen = new Set<string>();
  for (const h of list) {
    if (!h.date.startsWith(`${forYear}-`)) throw badRequest("holidayOutsideYear", { date: h.date, year: forYear });
    if (seen.has(h.date)) throw badRequest("holidayTwice", { date: h.date });
    seen.add(h.date);
  }
  return [...list].sort((a, b) => a.date.localeCompare(b.date));
}

function dayBefore(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! - 1)).toISOString().slice(0, 10);
}

/** Dutch names for the Belgian public holidays, by the holiday service's English name. */
const BELGIAN_HOLIDAYS_NL: Record<string, string> = {
  "New Year's Day": "Nieuwjaar",
  "Easter Monday": "Paasmaandag",
  "Labour Day": "Feest van de Arbeid",
  "Ascension Day": "O.L.H. Hemelvaart",
  "Whit Monday": "Pinkstermaandag",
  "Pentecost Monday": "Pinkstermaandag",
  "Belgian National Day": "Nationale feestdag",
  "National Day": "Nationale feestdag",
  "Assumption Day": "O.L.V. Hemelvaart",
  "Assumption of Mary": "O.L.V. Hemelvaart",
  "All Saints' Day": "Allerheiligen",
  "Armistice Day": "Wapenstilstand",
  "Christmas Day": "Kerstmis",
};

/** Listed as public holidays by the service, but always on a Sunday and not one of the legal days off. */
const NOT_A_DAY_OFF = new Set(["Easter Sunday", "Whit Sunday", "Pentecost"]);

/** The public holiday service. Only the year and the country code are sent. */
const HOLIDAY_SERVICE = "https://date.nager.at/api/v3/PublicHolidays";

async function fetchBelgianHolidays(forYear: number, lang: "en" | "nl"): Promise<Holiday[]> {
  let data: { date: string; name: string; localName: string; global: boolean; types?: string[] }[];
  try {
    const res = await fetch(`${HOLIDAY_SERVICE}/${forYear}/BE`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    data = (await res.json()) as typeof data;
  } catch {
    throw new HttpError(502, "holiday_sync_failed", "holidaySyncFailed");
  }
  return data
    // National days off only: not bank holidays, not the Sundays of Easter and Pentecost.
    .filter(
      (h) =>
        h.global !== false &&
        (h.types ?? ["Public"]).includes("Public") &&
        !NOT_A_DAY_OFF.has(h.name) &&
        /^\d{4}-\d{2}-\d{2}$/.test(h.date),
    )
    .map((h) => ({ date: h.date, name: (lang === "nl" ? BELGIAN_HOLIDAYS_NL[h.name] : undefined) ?? h.name }))
    .slice(0, L.holidaysPerTemplate);
}

async function scheduleDto(row: typeof schema.scheduleTemplates.$inferSelect, employeeCount: number): Promise<ScheduleTemplateDto> {
  const week = row.week as WeekPlan;
  return {
    id: row.id,
    name: row.name,
    week,
    weeklyMinutes: weeklyMinutes(week),
    employeeCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const ClockSettingsBody = z.object({
  autoClockOut: z.boolean(),
  autoClockOutTime: z.string().refine(isTimeOfDay, "timeInvalid"),
});

export const planningRoutes: FastifyPluginAsync = async (app) => {
  // --- Time clock settings ---------------------------------------------------

  app.get("/api/planning/clock-settings", { preHandler: requirePermission("planning.view") }, async (req): Promise<TimeClockSettings> => {
    await assertPermission(req.user!.id, "planning.view");
    return getSetting("timeClock");
  });

  app.put("/api/planning/clock-settings", { preHandler: requirePermission("planning.manage") }, async (req): Promise<TimeClockSettings> => {
    await assertPermission(req.user!.id, "planning.manage");
    const body = ClockSettingsBody.parse(req.body);
    // Before noon would close the clock in the middle of a normal working day.
    if (minutesOf(body.autoClockOutTime) < 12 * 60) throw badRequest("autoClockOutTooEarly");
    const before = await getSetting("timeClock");
    await setSetting("timeClock", body, req.user!.id);
    await audit(req, "settings.time_clock_changed", { type: "settings", id: "timeClock" }, { before, after: body });
    return body;
  });

  // --- Schedule templates ---------------------------------------------------

  app.get("/api/planning/schedules", { preHandler: requirePermission("planning.view") }, async (req): Promise<ScheduleTemplateDto[]> => {
    await assertPermission(req.user!.id, "planning.view");
    const rows = await db.select().from(schema.scheduleTemplates).orderBy(asc(schema.scheduleTemplates.name));
    const counts = await db
      .select({ id: schema.employeeSchedules.templateId, n: count() })
      .from(schema.employeeSchedules)
      .groupBy(schema.employeeSchedules.templateId);
    return Promise.all(rows.map((r) => scheduleDto(r, counts.find((c) => c.id === r.id)?.n ?? 0)));
  });

  app.post("/api/planning/schedules", { preHandler: requirePermission("planning.manage") }, async (req) => {
    await assertPermission(req.user!.id, "planning.manage");
    const body = ScheduleBody.parse(req.body);
    const week = cleanWeek(body.week);
    const [row] = await db.insert(schema.scheduleTemplates).values({ name: body.name, week, createdBy: req.user!.id }).returning();
    await audit(req, "planning.schedule_created", { type: "schedule_template", id: row!.id }, { name: body.name, week });
    return scheduleDto(row!, 0);
  });

  app.put("/api/planning/schedules/:id", { preHandler: requirePermission("planning.manage") }, async (req) => {
    await assertPermission(req.user!.id, "planning.manage");
    const { id } = IdParams.parse(req.params);
    const body = ScheduleBody.parse(req.body);
    const week = cleanWeek(body.week);
    const [old] = await db.select().from(schema.scheduleTemplates).where(eq(schema.scheduleTemplates.id, id));
    if (!old) throw notFound("templateNotFound");
    const [row] = await db
      .update(schema.scheduleTemplates)
      .set({ name: body.name, week, updatedAt: new Date() })
      .where(eq(schema.scheduleTemplates.id, id))
      .returning();
    await audit(req, "planning.schedule_changed", { type: "schedule_template", id }, {
      before: { name: old.name, week: old.week },
      after: { name: body.name, week },
    });
    return scheduleDto(row!, 0);
  });

  app.delete("/api/planning/schedules/:id", { preHandler: requirePermission("planning.manage") }, async (req) => {
    await assertPermission(req.user!.id, "planning.manage");
    const { id } = IdParams.parse(req.params);
    const [used] = await db.select({ n: count() }).from(schema.employeeSchedules).where(eq(schema.employeeSchedules.templateId, id));
    if (used && used.n > 0) throw conflict("templateInUse", "template_in_use");
    const [old] = await db.delete(schema.scheduleTemplates).where(eq(schema.scheduleTemplates.id, id)).returning();
    if (!old) throw notFound("templateNotFound");
    await audit(req, "planning.schedule_deleted", { type: "schedule_template", id }, { name: old.name, week: old.week });
    return { ok: true };
  });

  // --- Holiday templates ----------------------------------------------------

  app.get("/api/planning/holidays", { preHandler: requirePermission("planning.view") }, async (req): Promise<HolidayTemplateDto[]> => {
    await assertPermission(req.user!.id, "planning.view");
    const rows = await db.select().from(schema.holidayTemplates).orderBy(desc(schema.holidayTemplates.year), asc(schema.holidayTemplates.name));
    const counts = await db
      .select({ id: schema.employeeHolidayTemplates.templateId, n: count() })
      .from(schema.employeeHolidayTemplates)
      .groupBy(schema.employeeHolidayTemplates.templateId);
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      year: r.year,
      holidays: r.holidays as Holiday[],
      employeeCount: counts.find((c) => c.id === r.id)?.n ?? 0,
      updatedAt: r.updatedAt.toISOString(),
    }));
  });

  // Fetches the Belgian public holidays of a year; nothing is saved.
  app.get("/api/planning/holidays/sync", { preHandler: requirePermission("planning.manage") }, async (req): Promise<HolidaySyncResult> => {
    await assertPermission(req.user!.id, "planning.manage");
    const { year: y } = z.object({ year: z.coerce.number().pipe(year) }).parse(req.query);
    return { year: y, holidays: await fetchBelgianHolidays(y, languageOf(req)) };
  });

  app.post("/api/planning/holidays", { preHandler: requirePermission("planning.manage") }, async (req) => {
    await assertPermission(req.user!.id, "planning.manage");
    const body = HolidayBody.parse(req.body);
    const holidays = cleanHolidays(body.holidays, body.year);
    const [row] = await db
      .insert(schema.holidayTemplates)
      .values({ name: body.name, year: body.year, holidays, createdBy: req.user!.id })
      .returning();
    await audit(req, "planning.holidays_created", { type: "holiday_template", id: row!.id }, { name: body.name, year: body.year, holidays });
    return { id: row!.id };
  });

  app.put("/api/planning/holidays/:id", { preHandler: requirePermission("planning.manage") }, async (req) => {
    await assertPermission(req.user!.id, "planning.manage");
    const { id } = IdParams.parse(req.params);
    const body = HolidayBody.parse(req.body);
    const holidays = cleanHolidays(body.holidays, body.year);
    const [old] = await db.select().from(schema.holidayTemplates).where(eq(schema.holidayTemplates.id, id));
    if (!old) throw notFound("templateNotFound");
    if (old.year !== body.year) {
      const [used] = await db
        .select({ n: count() })
        .from(schema.employeeHolidayTemplates)
        .where(eq(schema.employeeHolidayTemplates.templateId, id));
      if (used && used.n > 0) throw conflict("holidayYearLinked", "year_linked");
    }
    await db
      .update(schema.holidayTemplates)
      .set({ name: body.name, year: body.year, holidays, updatedAt: new Date() })
      .where(eq(schema.holidayTemplates.id, id));
    await audit(req, "planning.holidays_changed", { type: "holiday_template", id }, {
      before: { name: old.name, year: old.year, holidays: old.holidays },
      after: { name: body.name, year: body.year, holidays },
    });
    return { ok: true };
  });

  app.delete("/api/planning/holidays/:id", { preHandler: requirePermission("planning.manage") }, async (req) => {
    await assertPermission(req.user!.id, "planning.manage");
    const { id } = IdParams.parse(req.params);
    const [used] = await db
      .select({ n: count() })
      .from(schema.employeeHolidayTemplates)
      .where(eq(schema.employeeHolidayTemplates.templateId, id));
    if (used && used.n > 0) throw conflict("templateInUse", "template_in_use");
    const [old] = await db.delete(schema.holidayTemplates).where(eq(schema.holidayTemplates.id, id)).returning();
    if (!old) throw notFound("templateNotFound");
    await audit(req, "planning.holidays_deleted", { type: "holiday_template", id }, { name: old.name, year: old.year });
    return { ok: true };
  });

  // --- Employees ------------------------------------------------------------

  app.get("/api/planning/employees", { preHandler: requirePermission("planning.view") }, async (req): Promise<EmployeePlanningDto[]> => {
    await assertPermission(req.user!.id, "planning.view");
    const people = await db
      .select({ id: schema.employees.id, name: schema.users.displayName, department: schema.employees.department })
      .from(schema.employees)
      .innerJoin(schema.users, eq(schema.users.id, schema.employees.userId))
      .orderBy(asc(schema.users.displayName));
    const [schedules, holidays] = await Promise.all([
      db
        .select({ a: schema.employeeSchedules, name: schema.scheduleTemplates.name })
        .from(schema.employeeSchedules)
        .innerJoin(schema.scheduleTemplates, eq(schema.scheduleTemplates.id, schema.employeeSchedules.templateId))
        .orderBy(desc(schema.employeeSchedules.validFrom)),
      db
        .select({ employeeId: schema.employeeHolidayTemplates.employeeId, id: schema.holidayTemplates.id, name: schema.holidayTemplates.name, year: schema.holidayTemplates.year })
        .from(schema.employeeHolidayTemplates)
        .innerJoin(schema.holidayTemplates, eq(schema.holidayTemplates.id, schema.employeeHolidayTemplates.templateId))
        .orderBy(desc(schema.holidayTemplates.year)),
    ]);
    return people.map((p) => ({
      employeeId: p.id,
      displayName: p.name,
      department: p.department,
      schedules: schedules
        .filter((s) => s.a.employeeId === p.id)
        .map((s) => ({ id: s.a.id, templateId: s.a.templateId, templateName: s.name, validFrom: s.a.validFrom, validTo: s.a.validTo })),
      holidayTemplates: holidays.filter((h) => h.employeeId === p.id).map(({ id, name, year: y }) => ({ id, name, year: y })),
    }));
  });

  // Link a schedule template from a date: the current period ends the day before, later periods are replaced.
  app.post("/api/planning/employees/schedule", { preHandler: requirePermission("planning.manage") }, async (req) => {
    await assertPermission(req.user!.id, "planning.manage");
    const body = LinkSchedule.parse(req.body);
    const [tpl] = await db.select().from(schema.scheduleTemplates).where(eq(schema.scheduleTemplates.id, body.templateId));
    if (!tpl) throw notFound("templateNotFound");
    const found = await db.select({ id: schema.employees.id }).from(schema.employees).where(inArray(schema.employees.id, body.employeeIds));
    if (found.length !== new Set(body.employeeIds).size) throw notFound("employeeNotFound");

    for (const employeeId of new Set(body.employeeIds)) {
      await db.transaction(async (tx) => {
        const S = schema.employeeSchedules;
        const removed = await tx.delete(S).where(and(eq(S.employeeId, employeeId), gte(S.validFrom, body.validFrom))).returning();
        const ended = await tx
          .update(S)
          .set({ validTo: dayBefore(body.validFrom) })
          .where(and(eq(S.employeeId, employeeId), lt(S.validFrom, body.validFrom), or(isNull(S.validTo), gte(S.validTo, body.validFrom))))
          .returning();
        await tx.insert(S).values({ employeeId, templateId: body.templateId, validFrom: body.validFrom });
        await audit(req, "planning.employee_schedule_set", { type: "employee", id: employeeId }, {
          template: tpl.name,
          validFrom: body.validFrom,
          replaced: removed.map((r) => ({ templateId: r.templateId, validFrom: r.validFrom, validTo: r.validTo })),
          ended: ended.map((r) => ({ templateId: r.templateId, validFrom: r.validFrom })),
        });
      });
    }
    return { ok: true, count: new Set(body.employeeIds).size };
  });

  app.delete("/api/planning/employees/:id/schedules/:assignmentId", { preHandler: requirePermission("planning.manage") }, async (req) => {
    await assertPermission(req.user!.id, "planning.manage");
    const { id, assignmentId } = z.object({ id: z.uuid(), assignmentId: z.uuid() }).parse(req.params);
    const [old] = await db
      .delete(schema.employeeSchedules)
      .where(and(eq(schema.employeeSchedules.id, assignmentId), eq(schema.employeeSchedules.employeeId, id)))
      .returning();
    if (!old) throw notFound();
    await audit(req, "planning.employee_schedule_removed", { type: "employee", id }, {
      templateId: old.templateId,
      validFrom: old.validFrom,
      validTo: old.validTo,
    });
    return { ok: true };
  });

  // Link a holiday template; it replaces the employee's template of the same year.
  app.post("/api/planning/employees/holidays", { preHandler: requirePermission("planning.manage") }, async (req) => {
    await assertPermission(req.user!.id, "planning.manage");
    const body = LinkHolidays.parse(req.body);
    const [tpl] = await db.select().from(schema.holidayTemplates).where(eq(schema.holidayTemplates.id, body.templateId));
    if (!tpl) throw notFound("templateNotFound");
    const found = await db.select({ id: schema.employees.id }).from(schema.employees).where(inArray(schema.employees.id, body.employeeIds));
    if (found.length !== new Set(body.employeeIds).size) throw notFound("employeeNotFound");
    for (const employeeId of new Set(body.employeeIds)) {
      const E = schema.employeeHolidayTemplates;
      const [before] = await db.select().from(E).where(and(eq(E.employeeId, employeeId), eq(E.year, tpl.year)));
      await db
        .insert(E)
        .values({ employeeId, templateId: tpl.id, year: tpl.year })
        .onConflictDoUpdate({ target: [E.employeeId, E.year], set: { templateId: tpl.id } });
      await audit(req, "planning.employee_holidays_set", { type: "employee", id: employeeId }, {
        year: tpl.year,
        before: before?.templateId ?? null,
        after: { templateId: tpl.id, name: tpl.name },
      });
    }
    return { ok: true, count: new Set(body.employeeIds).size };
  });

  app.delete("/api/planning/employees/:id/holidays/:year", { preHandler: requirePermission("planning.manage") }, async (req) => {
    await assertPermission(req.user!.id, "planning.manage");
    const { id, year: y } = z.object({ id: z.uuid(), year: z.coerce.number().int() }).parse(req.params);
    const E = schema.employeeHolidayTemplates;
    const [old] = await db.delete(E).where(and(eq(E.employeeId, id), eq(E.year, y))).returning();
    if (!old) throw notFound();
    await audit(req, "planning.employee_holidays_removed", { type: "employee", id }, { year: y, templateId: old.templateId });
    return { ok: true };
  });
};
