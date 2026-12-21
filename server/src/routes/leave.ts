/**
 * Leave requests: an employee requests leave or asks to cancel approved leave;
 * the employer, HR or an admin decides. Only an approved request writes
 * `leave_days`. HR and the employer can also change the leave on a day of
 * another employee (day correction). See docs/ARCHITECTURE.md ("Leave").
 */
import {
  COUNTER_TYPES,
  LEAVE_LIMITS,
  dayFraction,
  isRequestableCounter,
  isTimeOfDay,
  leaveAmount,
  type CounterDto,
  type CounterTypeKey,
  type LeaveDayAmount,
  type LeaveMailSettings,
  type LeaveMailSettingsDto,
  type LeavePortion,
  type LeavePreviewDto,
  type LeaveRequestDto,
  type LeaveRequestKind,
  type LeaveRequestStatus,
} from "@tikklok/shared";
import { and, asc, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { todayLocal } from "../time/model.js";
import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import { z } from "zod";
import { assertPermission, requirePermission } from "../auth/rbac.js";
import { db, schema } from "../db/index.js";
import { audit } from "../lib/audit.js";
import { HttpError, badRequest, conflict, forbidden, notFound } from "../lib/errors.js";
import { tr } from "../lib/messages.js";
import { getSetting, setSetting } from "../lib/settings.js";
import { approvers, notifyDecision, notifyNewRequest, sendTestMail } from "../leave/mail.js";
import { queueLeaveSync } from "../calendar/sync.js";
import {
  assertDaysOpen,
  assertRoom,
  countersFor,
  leaveSpanOn,
  lockEmployeeLeave,
  partOfRequest,
  plannedBlocks,
  plannedMinutes,
  requestDays,
  unitOf,
  type PartOfDay,
} from "../leave/model.js";

type RequestRow = typeof schema.leaveRequests.$inferSelect;

const IsoDate = z.iso.date("dateInvalid");
const TimeOfDay = z.string().refine(isTimeOfDay, "timeInvalid");
const Minutes = z.number().int().min(1, "leaveMinutesRange").max(LEAVE_LIMITS.minutesPerDayMax, "leaveMinutesRange");
const CounterKey = z.enum(COUNTER_TYPES.map((c) => c.key) as [CounterTypeKey, ...CounterTypeKey[]], "counterUnknown");

const RequestBody = z.object({
  counterType: CounterKey.refine(isRequestableCounter, "leaveCounterNotRequestable"),
  from: IsoDate,
  to: IsoDate,
  portion: z.enum(["full", "half", "hours"], "pickFromList"),
  /** Only for `half`: morning or afternoon. */
  halfPart: z.enum(["am", "pm"], "pickFromList").nullable().optional(),
  /** Only for `hours`: "HH:MM". */
  startTime: TimeOfDay.nullable().optional(),
  endTime: TimeOfDay.nullable().optional(),
  comment: z.string().trim().max(LEAVE_LIMITS.commentLength).default(""),
});

type Body = z.infer<typeof RequestBody>;

/** The half or the times of a new request; checks that the one its portion needs is there. */
function partOf(body: Body): PartOfDay & { halfPart: "am" | "pm" | null; startTime: string | null; endTime: string | null } {
  if (body.portion === "half" && !body.halfPart) throw badRequest("leaveHalfPartRequired");
  if (body.portion === "hours" && !(body.startTime && body.endTime)) throw badRequest("leaveTimesRequired");
  return {
    halfPart: body.portion === "half" ? body.halfPart! : null,
    startTime: body.portion === "hours" ? body.startTime! : null,
    endTime: body.portion === "hours" ? body.endTime! : null,
  };
}

const CommentBody = z.object({ comment: z.string().trim().max(LEAVE_LIMITS.commentLength).default("") });
const NoteBody = z.object({ note: z.string().trim().max(LEAVE_LIMITS.commentLength).default("") });
const IdParams = z.object({ id: z.uuid() });
const ListQuery = z.object({ status: z.enum(["pending", "decided"]).default("pending") });

const DayParams = z.object({ id: z.uuid(), date: IsoDate });
const DayBody = z.object({
  entries: z
    .array(z.object({ counterType: CounterKey, minutes: Minutes }))
    .max(LEAVE_LIMITS.entriesPerDay, "leaveTooManyEntries"),
});

const MailBody = z.object({
  recipients: z.enum(["approvers", "selected"], "pickFromList").default("approvers"),
  recipientUserIds: z.array(z.uuid()).max(500).default([]),
  enabled: z.boolean(),
  fromMailbox: z.string().trim().max(200),
});
const MailTestBody = z.object({ fromMailbox: z.string().trim().max(200) });
const looksLikeMailbox = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

async function employeeOfUser(userId: string): Promise<string | null> {
  const [e] = await db.select({ id: schema.employees.id }).from(schema.employees).where(eq(schema.employees.userId, userId));
  return e?.id ?? null;
}

async function ownEmployee(req: FastifyRequest): Promise<string> {
  const id = await employeeOfUser(req.user!.id);
  if (!id) throw forbidden("notAnEmployee");
  return id;
}

async function employeePerson(employeeId: string) {
  const [e] = await db
    .select({ name: schema.users.displayName, userId: schema.users.id, email: schema.users.email, language: schema.users.uiLanguage })
    .from(schema.employees)
    .innerJoin(schema.users, eq(schema.users.id, schema.employees.userId))
    .where(eq(schema.employees.id, employeeId));
  if (!e) throw notFound("employeeNotFound");
  return e;
}



async function toDtos(rows: RequestRow[]): Promise<LeaveRequestDto[]> {
  if (!rows.length) return [];
  const employeeIds = [...new Set(rows.map((r) => r.employeeId))];
  const deciderIds = [...new Set(rows.map((r) => r.decidedBy).filter((x): x is string => Boolean(x)))];
  const approvedIds = rows.filter((r) => r.kind === "take" && r.status === "approved").map((r) => r.id);
  const [people, deciders, cancels] = await Promise.all([
    db
      .select({ id: schema.employees.id, name: schema.users.displayName })
      .from(schema.employees)
      .innerJoin(schema.users, eq(schema.users.id, schema.employees.userId))
      .where(inArray(schema.employees.id, employeeIds)),
    deciderIds.length
      ? db.select({ id: schema.users.id, name: schema.users.displayName }).from(schema.users).where(inArray(schema.users.id, deciderIds))
      : [],
    approvedIds.length
      ? db
          .select({ cancelsId: schema.leaveRequests.cancelsId })
          .from(schema.leaveRequests)
          .where(and(inArray(schema.leaveRequests.cancelsId, approvedIds), eq(schema.leaveRequests.status, "pending")))
      : [],
  ]);
  const names = new Map(people.map((p) => [p.id, p.name]));
  const deciderNames = new Map(deciders.map((d) => [d.id, d.name]));
  const cancelPending = new Set(cancels.map((c) => c.cancelsId));

  // Below zero: per employee and year, the remaining balance minus everything pending.
  const counterCache = new Map<string, Promise<CounterDto[]>>();
  const countersOf = (employeeId: string, year: number) => {
    const key = `${employeeId}|${year}`;
    if (!counterCache.has(key)) counterCache.set(key, countersFor(employeeId, year));
    return counterCache.get(key)!;
  };

  return Promise.all(
    rows.map(async (r) => {
      const unit = unitOf(r.counterType);
      const days = r.days as LeaveDayAmount[];
      let belowZero = false;
      if (r.kind === "take" && r.status === "pending") {
        const c = (await countersOf(r.employeeId, Number(r.fromDate.slice(0, 4)))).find((x) => x.type === r.counterType);
        belowZero = c ? c.remaining - c.requested < 0 : false;
      }
      return {
        id: r.id,
        employeeId: r.employeeId,
        employeeName: names.get(r.employeeId) ?? "—",
        kind: r.kind as LeaveRequestKind,
        cancelsId: r.cancelsId,
        counterType: r.counterType as CounterTypeKey,
        unit,
        from: r.fromDate,
        to: r.toDate,
        portion: r.portion as LeavePortion,
        halfPart: r.halfPart as "am" | "pm" | null,
        startTime: r.startTime,
        endTime: r.endTime,
        days,
        amount: leaveAmount(days, unit),
        comment: r.comment,
        status: r.status as LeaveRequestStatus,
        createdAt: r.createdAt.toISOString(),
        decidedAt: r.decidedAt?.toISOString() ?? null,
        decidedBy: r.decidedBy ? (deciderNames.get(r.decidedBy) ?? null) : null,
        decisionNote: r.decisionNote,
        cancelPending: cancelPending.has(r.id),
        belowZero,
      };
    }),
  );
}

async function loadRequest(id: string): Promise<RequestRow> {
  const [r] = await db.select().from(schema.leaveRequests).where(eq(schema.leaveRequests.id, id));
  if (!r) throw notFound("leaveRequestNotFound");
  return r;
}

const auditView = (
  r: Pick<RequestRow, "kind" | "counterType" | "fromDate" | "toDate" | "portion" | "halfPart" | "startTime" | "endTime" | "days" | "status">,
) => ({
  kind: r.kind,
  counter: r.counterType,
  from: r.fromDate,
  to: r.toDate,
  portion: r.portion,
  halfPart: r.halfPart ?? undefined,
  times: r.startTime ? `${r.startTime}-${r.endTime}` : undefined,
  amount: leaveAmount(r.days as LeaveDayAmount[], unitOf(r.counterType)),
  status: r.status,
});

export const leaveRoutes: FastifyPluginAsync = async (app) => {
  // --- Own leave ------------------------------------------------------------

  app.get("/api/leave/me", { preHandler: requirePermission("leave.request") }, async (req) => {
    await assertPermission(req.user!.id, "leave.request");
    const employeeId = await employeeOfUser(req.user!.id);
    const year = z.object({ year: z.coerce.number().int().min(2000).max(2100).optional() }).parse(req.query).year ?? Number(todayLocal().slice(0, 4));
    if (!employeeId) return { employeeId: null, year, counters: [], next: { year: year + 1, counters: [] }, requests: [] };
    const rows = await db
      .select()
      .from(schema.leaveRequests)
      .where(eq(schema.leaveRequests.employeeId, employeeId))
      .orderBy(desc(schema.leaveRequests.createdAt))
      .limit(50);
    // The next year too: leave for next year can be requested now, against next year's balance.
    const [counters, nextCounters, requests] = await Promise.all([
      countersFor(employeeId, year),
      countersFor(employeeId, year + 1),
      toDtos(rows),
    ]);
    return { employeeId, year, counters, next: { year: year + 1, counters: nextCounters }, requests };
  });

  app.post("/api/leave/preview", { preHandler: requirePermission("leave.request") }, async (req): Promise<LeavePreviewDto> => {
    await assertPermission(req.user!.id, "leave.request");
    const body = RequestBody.parse(req.body);
    const employeeId = await ownEmployee(req);
    const part = partOf(body);
    const days = await requestDays(employeeId, body.from, body.to, body.portion, part);
    const unit = unitOf(body.counterType);
    const amount = leaveAmount(days, unit);
    const c = (await countersFor(employeeId, Number(body.from.slice(0, 4)))).find((x) => x.type === body.counterType)!;
    const span = body.portion === "full" ? null : leaveSpanOn((await plannedBlocks(employeeId, body.from, body.from)).get(body.from) ?? [], body.portion, part);
    return { days, amount, unit, remainingAfter: Math.round((c.remaining - c.requested - amount) * 100) / 100, span };
  });

  app.post("/api/leave/requests", { preHandler: requirePermission("leave.request") }, async (req) => {
    await assertPermission(req.user!.id, "leave.request");
    const body = RequestBody.parse(req.body);
    const employeeId = await ownEmployee(req);
    const part = partOf(body);
    const days = await requestDays(employeeId, body.from, body.to, body.portion, part);
    const row = await db.transaction(async (tx) => {
      await lockEmployeeLeave(tx, employeeId);
      await assertDaysOpen(tx, employeeId, days.map((d) => d.date));
      await assertRoom(tx, employeeId, days, null);
      const [inserted] = await tx
        .insert(schema.leaveRequests)
        .values({
          employeeId,
          kind: "take",
          counterType: body.counterType,
          fromDate: body.from,
          toDate: body.to,
          portion: body.portion,
          halfPart: part.halfPart,
          startTime: part.startTime,
          endTime: part.endTime,
          days,
          comment: body.comment,
          createdBy: req.user!.id,
        })
        .returning();
      return inserted!;
    });
    await audit(req, "leave.requested", { type: "leave_request", id: row.id }, { employeeId, after: auditView(row) });
    notifyNewRequest(req.log, row, req.user!.displayName, req.user!.id);
    queueLeaveSync(req.log, row.id);
    return (await toDtos([row]))[0];
  });

  // A pending request (leave or cancellation) can be withdrawn without approval.
  app.post("/api/leave/requests/:id/withdraw", { preHandler: requirePermission("leave.request") }, async (req) => {
    await assertPermission(req.user!.id, "leave.request");
    const { id } = IdParams.parse(req.params);
    const employeeId = await ownEmployee(req);
    const [row] = await db
      .update(schema.leaveRequests)
      .set({ status: "withdrawn", decidedAt: new Date(), decidedBy: req.user!.id })
      .where(and(eq(schema.leaveRequests.id, id), eq(schema.leaveRequests.employeeId, employeeId), eq(schema.leaveRequests.status, "pending")))
      .returning();
    if (!row) {
      const existing = await loadRequest(id);
      throw existing.employeeId !== employeeId ? forbidden("leaveNotOwn") : conflict("leaveNotPending", "not_pending");
    }
    await audit(req, "leave.withdrawn", { type: "leave_request", id }, { employeeId, before: { status: "pending" }, after: { status: "withdrawn" } });
    queueLeaveSync(req.log, id);
    return { ok: true };
  });

  // Cancelling approved leave is a request of its own, decided like any other.
  app.post("/api/leave/requests/:id/cancel", { preHandler: requirePermission("leave.request") }, async (req) => {
    await assertPermission(req.user!.id, "leave.request");
    const { id } = IdParams.parse(req.params);
    const { comment } = CommentBody.parse(req.body);
    const employeeId = await ownEmployee(req);
    const original = await loadRequest(id);
    if (original.employeeId !== employeeId) throw forbidden("leaveNotOwn");
    let row: RequestRow;
    try {
      row = await db.transaction(async (tx) => {
        // Same lock as approving: the original cannot be cancelled in between.
        await lockEmployeeLeave(tx, employeeId);
        const [current] = await tx.select().from(schema.leaveRequests).where(eq(schema.leaveRequests.id, id));
        if (current?.kind !== "take" || current.status !== "approved") throw conflict("leaveNotApproved", "not_approved");
        const [inserted] = (await tx
        .insert(schema.leaveRequests)
        .values({
          employeeId,
          kind: "cancel",
          cancelsId: original.id,
          counterType: original.counterType,
          fromDate: original.fromDate,
          toDate: original.toDate,
          portion: original.portion,
          halfPart: original.halfPart,
          startTime: original.startTime,
          endTime: original.endTime,
          days: original.days,
          comment,
          createdBy: req.user!.id,
        })
        .returning()) as [RequestRow];
        return inserted;
      });
    } catch (err) {
      // One pending cancellation per approved request (partial unique index).
      if ((err as { code?: string }).code === "23505" || (err as { cause?: { code?: string } }).cause?.code === "23505") {
        throw conflict("leaveCancelPending", "cancel_pending");
      }
      throw err;
    }
    await audit(req, "leave.cancel_requested", { type: "leave_request", id: row.id }, { employeeId, cancels: original.id, after: auditView(row) });
    notifyNewRequest(req.log, row, req.user!.displayName, req.user!.id);
    return (await toDtos([row]))[0];
  });

  // --- Deciding -------------------------------------------------------------

  app.get("/api/leave/requests", { preHandler: requirePermission("leave.view") }, async (req): Promise<LeaveRequestDto[]> => {
    await assertPermission(req.user!.id, "leave.view");
    const { status } = ListQuery.parse(req.query);
    const T = schema.leaveRequests;
    const rows =
      status === "pending"
        ? await db.select().from(T).where(eq(T.status, "pending")).orderBy(asc(T.createdAt)).limit(500)
        : await db.select().from(T).where(isNotNull(T.decidedAt)).orderBy(desc(T.decidedAt)).limit(100);
    return toDtos(rows);
  });

  app.get("/api/leave/pending-count", { preHandler: requirePermission("leave.approve") }, async (req) => {
    await assertPermission(req.user!.id, "leave.approve");
    const own = await employeeOfUser(req.user!.id);
    const rows = await db
      .select({ employeeId: schema.leaveRequests.employeeId })
      .from(schema.leaveRequests)
      .where(eq(schema.leaveRequests.status, "pending"));
    // Your own requests are not yours to decide.
    return { count: rows.filter((r) => r.employeeId !== own).length };
  });

  async function decide(req: FastifyRequest, approved: boolean) {
    await assertPermission(req.user!.id, "leave.approve");
    const { id } = IdParams.parse(req.params);
    const { note } = NoteBody.parse(req.body);
    const request = await loadRequest(id);
    if ((await employeeOfUser(req.user!.id)) === request.employeeId) throw forbidden("leaveApproveOwn");
    const now = new Date();
    const decision = { status: approved ? "approved" : "refused", decidedAt: now, decidedBy: req.user!.id, decisionNote: note };

    const decided = await db.transaction(async (tx) => {
      await lockEmployeeLeave(tx, request.employeeId);
      const [r] = await tx.select().from(schema.leaveRequests).where(eq(schema.leaveRequests.id, id)).for("update");
      if (!r || r.status !== "pending") throw conflict("leaveNotPending", "not_pending");
      let days = r.days as LeaveDayAmount[];

      if (approved && r.kind === "take") {
        // The planning may have changed since the request: take what it says now.
        days = await requestDays(r.employeeId, r.fromDate, r.toDate, r.portion as LeavePortion, partOfRequest(r));
        await assertDaysOpen(tx, r.employeeId, days.map((d) => d.date));
        await assertRoom(tx, r.employeeId, days, r.id);
        await tx.insert(schema.leaveDays).values(
          days.map((d) => ({
            employeeId: r.employeeId,
            date: d.date,
            counterType: r.counterType,
            minutes: d.minutes,
            days: d.days,
            requestId: r.id,
            createdBy: req.user!.id,
          })),
        );
      }
      if (approved && r.kind === "cancel") {
        const [original] = await tx.select().from(schema.leaveRequests).where(eq(schema.leaveRequests.id, r.cancelsId!)).for("update");
        if (!original || original.status !== "approved") throw conflict("leaveNotApproved", "not_approved");
        const taken = await tx.select({ date: schema.leaveDays.date }).from(schema.leaveDays).where(eq(schema.leaveDays.requestId, original.id));
        await assertDaysOpen(tx, r.employeeId, [...new Set(taken.map((t) => t.date))]);
        await tx.delete(schema.leaveDays).where(eq(schema.leaveDays.requestId, original.id));
        await tx.update(schema.leaveRequests).set({ status: "cancelled" }).where(eq(schema.leaveRequests.id, original.id));
      }
      const [updated] = await tx
        .update(schema.leaveRequests)
        .set({ ...decision, days })
        .where(and(eq(schema.leaveRequests.id, id), eq(schema.leaveRequests.status, "pending")))
        .returning();
      return updated!;
    });

    await audit(req, approved ? "leave.approved" : "leave.refused", { type: "leave_request", id }, {
      employeeId: decided.employeeId,
      before: auditView(request),
      after: auditView(decided),
      note: note || undefined,
    });
    const person = await employeePerson(decided.employeeId);
    notifyDecision(req.log, decided, person, approved, req.user!.displayName, note);
    queueLeaveSync(req.log, decided.id);
    return (await toDtos([decided]))[0];
  }

  app.post("/api/leave/requests/:id/approve", { preHandler: requirePermission("leave.approve") }, (req) => decide(req, true));
  app.post("/api/leave/requests/:id/refuse", { preHandler: requirePermission("leave.approve") }, (req) => decide(req, false));

  // --- Day correction -------------------------------------------------------

  // Replaces the leave lines of one day of another employee (sickness, a forgotten day, a correction).
  app.put("/api/leave/employees/:id/days/:date", { preHandler: requirePermission("leave.edit") }, async (req) => {
    await assertPermission(req.user!.id, "leave.edit");
    const { id, date } = DayParams.parse(req.params);
    const { entries } = DayBody.parse(req.body);
    if ((await employeeOfUser(req.user!.id)) === id) throw forbidden("leaveEditOwn");
    await employeePerson(id);
    if (entries.reduce((s, e) => s + e.minutes, 0) > LEAVE_LIMITS.minutesPerDayMax) throw badRequest("leaveMinutesRange");
    const planned = (await plannedMinutes(id, date, date)).get(date) ?? 0;

    const before = await db.transaction(async (tx) => {
      await lockEmployeeLeave(tx, id);
      await assertDaysOpen(tx, id, [date]);
      const old = await tx
        .select()
        .from(schema.leaveDays)
        .where(and(eq(schema.leaveDays.employeeId, id), eq(schema.leaveDays.date, date)));
      // A line on the same counter keeps the link to its request.
      const linked = new Map<string, string>();
      for (const o of old) if (o.requestId && !linked.has(o.counterType)) linked.set(o.counterType, o.requestId);
      await tx.delete(schema.leaveDays).where(and(eq(schema.leaveDays.employeeId, id), eq(schema.leaveDays.date, date)));
      if (entries.length) {
        await tx.insert(schema.leaveDays).values(
          entries.map((e) => {
            const requestId = linked.get(e.counterType) ?? null;
            linked.delete(e.counterType);
            return {
              employeeId: id,
              date,
              counterType: e.counterType,
              minutes: e.minutes,
              days: dayFraction(e.minutes, planned),
              requestId,
              createdBy: req.user!.id,
            };
          }),
        );
      }
      return old;
    });

    const view = (list: { counterType: string; minutes: number }[]) => list.map((l) => ({ counter: l.counterType, minutes: l.minutes }));
    await audit(req, "leave.day_changed", { type: "employee", id }, { date, before: view(before), after: view(entries) });
    return { ok: true };
  });

  // --- E-mail settings ------------------------------------------------------

  app.get("/api/admin/settings/leave-mail", { preHandler: requirePermission("settings.manage") }, async (req): Promise<LeaveMailSettingsDto> => {
    await assertPermission(req.user!.id, "settings.manage");
    const [settings, list] = await Promise.all([getSetting("leaveMail"), approvers(null)]);
    return { ...settings, approvers: list.map(({ id, displayName, email }) => ({ id, displayName, email })) };
  });

  app.put("/api/admin/settings/leave-mail", { preHandler: requirePermission("settings.manage") }, async (req) => {
    await assertPermission(req.user!.id, "settings.manage");
    const body = MailBody.parse(req.body);
    const fromMailbox = body.fromMailbox.toLowerCase();
    if ((body.enabled || fromMailbox) && !looksLikeMailbox(fromMailbox)) throw badRequest("mailboxInvalid");
    let recipientUserIds: string[] = [];
    if (body.recipients === "selected") {
      const allowed = new Set((await approvers(null)).map((a) => a.id));
      recipientUserIds = [...new Set(body.recipientUserIds)];
      if (!recipientUserIds.length) throw badRequest("mailRecipientsEmpty");
      if (recipientUserIds.some((id) => !allowed.has(id))) throw badRequest("mailRecipientNotApprover");
    }
    const before = await getSetting("leaveMail");
    const after = { enabled: body.enabled, fromMailbox, recipients: body.recipients, recipientUserIds };
    await setSetting("leaveMail", after, req.user!.id);
    await audit(req, "settings.changed", { type: "settings", id: "leaveMail" }, { before, after });
    return after;
  });

  app.post("/api/admin/settings/leave-mail/test", { preHandler: requirePermission("settings.manage") }, async (req) => {
    await assertPermission(req.user!.id, "settings.manage");
    const { fromMailbox } = MailTestBody.parse(req.body);
    if (!looksLikeMailbox(fromMailbox)) return { ok: false, message: tr(req, "mailboxInvalid") };
    const to = req.user!.email;
    if (!looksLikeMailbox(to)) return { ok: false, message: tr(req, "mailNoAddress") };
    try {
      await sendTestMail(fromMailbox.toLowerCase(), to, req.user!.language);
      await audit(req, "leave.mail_test", { type: "settings", id: "leaveMail" }, { fromMailbox: fromMailbox.toLowerCase() });
      return { ok: true, message: tr(req, "mailTestSent", { to }) };
    } catch (err) {
      req.log.warn({ err }, "Leave test mail failed");
      return { ok: false, message: err instanceof HttpError ? tr(req, err.key, err.vars) : tr(req, "mailFailed", { status: "—" }) };
    }
  });
};
