/**
 * Automatic counter increases. Every hour (and right after a rule changes)
 * each active rule adds its amount to the counter of every employee in its
 * scope for every month from its first month up to the current month
 * (Europe/Brussels) that is not there yet and not undone. An employee gets a
 * month when they are in service on the 1st of it (start/end date).
 */
import { monthsBetween, type AccrualScope } from "@tikklok/shared";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { FastifyBaseLogger } from "fastify";
import { db, schema } from "../db/index.js";
import { audit } from "../lib/audit.js";
import { todayLocal } from "../time/model.js";

type Rule = typeof schema.counterAccrualRules.$inferSelect;

function inScope(rule: Rule, employeeId: string): boolean {
  const scope = rule.scope as AccrualScope;
  if (scope === "only") return rule.employeeIds.includes(employeeId);
  if (scope === "except") return !rule.employeeIds.includes(employeeId);
  return true;
}

/** Adds what is missing for one rule; returns the number of new increases. */
export async function accrueRule(rule: Rule, actorUserId: string | null = null): Promise<number> {
  if (!rule.active) return 0;
  const current = todayLocal().slice(0, 7);
  const months = monthsBetween(rule.fromMonth, current).filter((m) => !rule.skippedMonths.includes(m));
  if (!months.length) return 0;
  const people = await db
    .select({ id: schema.employees.id, startDate: schema.employees.startDate, endDate: schema.employees.endDate })
    .from(schema.employees);
  let added = 0;
  for (const month of months) {
    const first = `${month}-01`;
    const eligible = people.filter(
      (p) => inScope(rule, p.id) && (!p.startDate || p.startDate <= first) && (!p.endDate || p.endDate >= first),
    );
    if (!eligible.length) continue;
    const inserted = await db
      .insert(schema.counterAccruals)
      .values(
        eligible.map((p) => ({
          employeeId: p.id,
          ruleId: rule.id,
          counterType: rule.counterType,
          month,
          year: Number(month.slice(0, 4)),
          amount: rule.amount,
        })),
      )
      .onConflictDoNothing()
      .returning({ id: schema.counterAccruals.id });
    if (!inserted.length) continue;
    added += inserted.length;
    await audit(
      null,
      "counters.accrued",
      { type: "accrual_rule", id: rule.id },
      { rule: rule.name, counterType: rule.counterType, month, amount: rule.amount, employees: inserted.length },
      actorUserId,
    );
  }
  return added;
}

export async function runAccruals(): Promise<number> {
  const rules = await db.select().from(schema.counterAccrualRules).where(eq(schema.counterAccrualRules.active, true));
  let added = 0;
  for (const rule of rules) added += await accrueRule(rule);
  return added;
}

export function startAccruals(log: FastifyBaseLogger): void {
  const tick = () =>
    void runAccruals()
      .then((n) => n > 0 && log.info({ added: n }, "Automatic counter increases added"))
      .catch((err) => log.error({ err }, "Automatic counter increases failed"));
  setTimeout(tick, 10_000).unref();
  setInterval(tick, 3600_000).unref();
}

/** Automatic increases of one employee and year per counter: the total and the months. */
export async function accruedFor(employeeId: string, year: number): Promise<Map<string, { total: number; months: string[] }>> {
  const rows = await db
    .select({ counterType: schema.counterAccruals.counterType, month: schema.counterAccruals.month, amount: schema.counterAccruals.amount })
    .from(schema.counterAccruals)
    .where(and(eq(schema.counterAccruals.employeeId, employeeId), eq(schema.counterAccruals.year, year)));
  const out = new Map<string, { total: number; months: string[] }>();
  for (const r of rows) {
    const e = out.get(r.counterType) ?? { total: 0, months: [] };
    e.total = Math.round((e.total + r.amount) * 100) / 100;
    if (!e.months.includes(r.month)) e.months.push(r.month);
    out.set(r.counterType, e);
  }
  for (const e of out.values()) e.months.sort();
  return out;
}

/** Removes the increases of a rule for a month (undo). */
export async function removeMonth(ruleId: string, month: string): Promise<number> {
  const removed = await db
    .delete(schema.counterAccruals)
    .where(and(eq(schema.counterAccruals.ruleId, ruleId), eq(schema.counterAccruals.month, month)))
    .returning({ id: schema.counterAccruals.id });
  return removed.length;
}

/** Number of increases per rule, to refuse deleting a rule that already added something. */
export async function accrualCounts(ruleIds: string[]): Promise<Map<string, number>> {
  if (!ruleIds.length) return new Map();
  const rows = await db
    .select({ ruleId: schema.counterAccruals.ruleId, n: sql<number>`count(*)::int` })
    .from(schema.counterAccruals)
    .where(inArray(schema.counterAccruals.ruleId, ruleIds))
    .groupBy(schema.counterAccruals.ruleId);
  return new Map(rows.map((r) => [r.ruleId, r.n]));
}
