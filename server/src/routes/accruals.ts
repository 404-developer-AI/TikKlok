/**
 * Automatic counter increases: rules, their history per month, undoing and
 * restoring a month. All under `employees.accruals`.
 */
import {
  ACCRUAL_LIMITS as L,
  COUNTER_TYPES,
  addMonths,
  type AccrualMonthDto,
  type AccrualOverviewDto,
  type AccrualRuleDto,
  type CounterTypeKey,
} from "@tikklok/shared";
import { asc, eq, inArray, sql } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { assertPermission, requirePermission } from "../auth/rbac.js";
import { db, schema } from "../db/index.js";
import { audit } from "../lib/audit.js";
import { badRequest, conflict, notFound } from "../lib/errors.js";
import { accrualCounts, accrueRule, removeMonth } from "../leave/accruals.js";
import { todayLocal } from "../time/model.js";

const PERMISSION = "employees.accruals";
const Month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "monthInvalid");
const IdParams = z.object({ id: z.uuid() });
const MonthParams = z.object({ id: z.uuid(), month: Month });

const RuleBody = z.object({
  name: z.string().trim().min(1, "accrualNameRequired").max(L.nameLength),
  active: z.boolean(),
  counterType: z.string().refine((v) => COUNTER_TYPES.some((c) => c.key === v), "pickFromList"),
  amount: z.number().positive("accrualAmountRange").max(L.amountMax, "accrualAmountRange"),
  fromMonth: Month,
  dayOfMonth: z.number().int().min(1, "accrualDayRange").max(28, "accrualDayRange").default(1),
  yearTotal: z.number().positive("accrualYearTotalRange").max(L.yearTotalMax, "accrualYearTotalRange").nullable().default(null),
  scope: z.enum(["all", "only", "except"], "pickFromList"),
  employeeIds: z.array(z.uuid()).max(L.employees).default([]),
});

type Row = typeof schema.counterAccrualRules.$inferSelect;

function dto(r: Row): AccrualRuleDto {
  return {
    id: r.id,
    name: r.name,
    active: r.active,
    counterType: r.counterType as CounterTypeKey,
    amount: r.amount,
    fromMonth: r.fromMonth,
    dayOfMonth: r.dayOfMonth,
    yearTotal: r.yearTotal,
    scope: r.scope as AccrualRuleDto["scope"],
    employeeIds: r.employeeIds,
    skippedMonths: r.skippedMonths,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function view(r: Pick<Row, "name" | "active" | "counterType" | "amount" | "fromMonth" | "dayOfMonth" | "yearTotal" | "scope" | "employeeIds">) {
  return {
    name: r.name,
    active: r.active,
    counterType: r.counterType,
    amount: r.amount,
    fromMonth: r.fromMonth,
    dayOfMonth: r.dayOfMonth,
    yearTotal: r.yearTotal,
    scope: r.scope,
    employeeIds: r.employeeIds,
  };
}

async function validate(body: z.infer<typeof RuleBody>, existing: Row | null) {
  const current = todayLocal().slice(0, 7);
  // A new start month may reach back a year at most (to catch up), and not far ahead.
  if (!existing || existing.fromMonth !== body.fromMonth) {
    if (body.fromMonth < addMonths(current, -L.monthsBack)) throw badRequest("accrualTooFarBack", { months: L.monthsBack });
    if (body.fromMonth > addMonths(current, 24)) throw badRequest("accrualTooFarAhead");
  }
  if (body.yearTotal != null && body.yearTotal < body.amount) throw badRequest("accrualYearTotalBelowAmount");
  const ids = [...new Set(body.employeeIds)];
  if (body.scope !== "all" && !ids.length) throw badRequest("pickEmployees");
  if (ids.length) {
    const found = await db.select({ id: schema.employees.id }).from(schema.employees).where(inArray(schema.employees.id, ids));
    if (found.length !== ids.length) throw notFound("employeeNotFound");
  }
  return { ...body, employeeIds: body.scope === "all" ? [] : ids };
}

async function load(id: string): Promise<Row> {
  const [r] = await db.select().from(schema.counterAccrualRules).where(eq(schema.counterAccrualRules.id, id));
  if (!r) throw notFound("accrualRuleNotFound");
  return r;
}

export const accrualRoutes: FastifyPluginAsync = async (app) => {
  app.get("/api/accruals", { preHandler: requirePermission(PERMISSION) }, async (req): Promise<AccrualOverviewDto> => {
    await assertPermission(req.user!.id, PERMISSION);
    const rules = await db.select().from(schema.counterAccrualRules).orderBy(asc(schema.counterAccrualRules.createdAt));
    const since = addMonths(todayLocal().slice(0, 7), -L.historyMonths);
    const history = await db.execute<{ rule_id: string; month: string; employees: number; total: string; at: Date }>(sql`
      SELECT rule_id, month, count(*)::int AS employees, sum(amount)::text AS total, min(created_at) AS at
      FROM counter_accruals WHERE month >= ${since}
      GROUP BY rule_id, month ORDER BY month DESC`);
    return {
      rules: rules.map(dto),
      history: history.rows.map(
        (h): AccrualMonthDto => ({ ruleId: h.rule_id, month: h.month, employees: h.employees, total: Number(h.total), at: new Date(h.at).toISOString() }),
      ),
    };
  });

  app.post("/api/accruals/rules", { preHandler: requirePermission(PERMISSION) }, async (req) => {
    await assertPermission(req.user!.id, PERMISSION);
    const [{ n }] = (await db.select({ n: sql<number>`count(*)::int` }).from(schema.counterAccrualRules)) as [{ n: number }];
    if (n >= L.rules) throw badRequest("accrualTooMany", { max: L.rules });
    const body = await validate(RuleBody.parse(req.body), null);
    const [row] = await db
      .insert(schema.counterAccrualRules)
      .values({ ...body, createdBy: req.user!.id })
      .returning();
    await audit(req, "counters.accrual_rule_created", { type: "accrual_rule", id: row!.id }, { after: view(row!) });
    // Add what is due now (for example this month), so the effect shows right away.
    const added = await accrueRule(row!, req.user!.id);
    return { rule: dto(row!), added };
  });

  app.put("/api/accruals/rules/:id", { preHandler: requirePermission(PERMISSION) }, async (req) => {
    await assertPermission(req.user!.id, PERMISSION);
    const { id } = IdParams.parse(req.params);
    const before = await load(id);
    const body = await validate(RuleBody.parse(req.body), before);
    // The counter and amount of months already added stay as they were; changes count from now on.
    const [row] = await db
      .update(schema.counterAccrualRules)
      .set({ ...body, updatedAt: new Date() })
      .where(eq(schema.counterAccrualRules.id, id))
      .returning();
    await audit(req, "counters.accrual_rule_changed", { type: "accrual_rule", id }, { before: view(before), after: view(row!) });
    const added = await accrueRule(row!, req.user!.id);
    return { rule: dto(row!), added };
  });

  app.delete("/api/accruals/rules/:id", { preHandler: requirePermission(PERMISSION) }, async (req) => {
    await assertPermission(req.user!.id, PERMISSION);
    const { id } = IdParams.parse(req.params);
    const before = await load(id);
    if ((await accrualCounts([id])).get(id)) throw conflict("accrualRuleUsed", "rule_used");
    await db.delete(schema.counterAccrualRules).where(eq(schema.counterAccrualRules.id, id));
    await audit(req, "counters.accrual_rule_deleted", { type: "accrual_rule", id }, { before: view(before) });
    return { ok: true };
  });

  // Undo a month: the increases go away and the job does not add them again.
  app.post("/api/accruals/rules/:id/months/:month/undo", { preHandler: requirePermission(PERMISSION) }, async (req) => {
    await assertPermission(req.user!.id, PERMISSION);
    const { id, month } = MonthParams.parse(req.params);
    const rule = await load(id);
    const removed = await removeMonth(id, month);
    const skipped = [...new Set([...rule.skippedMonths, month])].sort();
    await db.update(schema.counterAccrualRules).set({ skippedMonths: skipped, updatedAt: new Date() }).where(eq(schema.counterAccrualRules.id, id));
    await audit(req, "counters.accrual_month_undone", { type: "accrual_rule", id }, { rule: rule.name, month, removed });
    return { ok: true, removed };
  });

  // Restore an undone month: the job may add it again (right away).
  app.post("/api/accruals/rules/:id/months/:month/restore", { preHandler: requirePermission(PERMISSION) }, async (req) => {
    await assertPermission(req.user!.id, PERMISSION);
    const { id, month } = MonthParams.parse(req.params);
    const rule = await load(id);
    if (!rule.skippedMonths.includes(month)) return { ok: true, added: 0 };
    const [row] = await db
      .update(schema.counterAccrualRules)
      .set({ skippedMonths: rule.skippedMonths.filter((m) => m !== month), updatedAt: new Date() })
      .where(eq(schema.counterAccrualRules.id, id))
      .returning();
    await audit(req, "counters.accrual_month_restored", { type: "accrual_rule", id }, { rule: rule.name, month });
    return { ok: true, added: await accrueRule(row!, req.user!.id) };
  });
};
