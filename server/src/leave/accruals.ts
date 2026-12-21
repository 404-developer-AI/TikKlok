/**
 * Automatic counter increases. Every hour (and right after a rule changes)
 * each active rule releases its amount on the counter of every employee in
 * its scope for every month from its first month whose release day (the
 * rule's day of the month, Europe/Brussels) has come, that is not there yet
 * and not undone. An employee gets a month when they are in service on its
 * release day (start/end date). With a maximum per year, a release is cut
 * off once the employee reached it in that calendar year. What is still to
 * be released this year shows as locked; it is not part of the balance.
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
/** The release date of a rule in a month, "YYYY-MM-DD". */
export function releaseDate(rule: Pick<Rule, "dayOfMonth">, month: string): string {
  return `${month}-${String(rule.dayOfMonth).padStart(2, "0")}`;
}

function inService(p: { startDate: string | null; endDate: string | null }, date: string): boolean {
  return (!p.startDate || p.startDate <= date) && (!p.endDate || p.endDate >= date);
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** What a rule released per employee in a year. */
async function releasedInYear(ruleId: string, year: number): Promise<Map<string, number>> {
  const rows = await db
    .select({ employeeId: schema.counterAccruals.employeeId, total: sql<string>`sum(${schema.counterAccruals.amount})::text` })
    .from(schema.counterAccruals)
    .where(and(eq(schema.counterAccruals.ruleId, ruleId), eq(schema.counterAccruals.year, year)))
    .groupBy(schema.counterAccruals.employeeId);
  return new Map(rows.map((r) => [r.employeeId, Number(r.total)]));
}

/** Adds what is due for one rule; returns the number of new increases. */
export async function accrueRule(rule: Rule, actorUserId: string | null = null): Promise<number> {
  if (!rule.active) return 0;
  const today = todayLocal();
  const months = monthsBetween(rule.fromMonth, today.slice(0, 7)).filter(
    (m) => !rule.skippedMonths.includes(m) && releaseDate(rule, m) <= today,
  );
  if (!months.length) return 0;
  const people = await db
    .select({ id: schema.employees.id, startDate: schema.employees.startDate, endDate: schema.employees.endDate })
    .from(schema.employees);
  let added = 0;
  const released = new Map<number, Map<string, number>>();
  for (const month of months) {
    const year = Number(month.slice(0, 4));
    if (!released.has(year)) released.set(year, rule.yearTotal == null ? new Map() : await releasedInYear(rule.id, year));
    const soFar = released.get(year)!;
    const date = releaseDate(rule, month);
    const values = people
      .filter((p) => inScope(rule, p.id) && inService(p, date))
      .map((p) => {
        const room = rule.yearTotal == null ? rule.amount : round2(Math.min(rule.amount, rule.yearTotal - (soFar.get(p.id) ?? 0)));
        return { employeeId: p.id, ruleId: rule.id, counterType: rule.counterType, month, year, amount: room };
      })
      .filter((v) => v.amount > 0);
    if (!values.length) continue;
    const inserted = await db
      .insert(schema.counterAccruals)
      .values(values)
      .onConflictDoNothing()
      .returning({ employeeId: schema.counterAccruals.employeeId, amount: schema.counterAccruals.amount });
    if (!inserted.length) continue;
    for (const r of inserted) soFar.set(r.employeeId, round2((soFar.get(r.employeeId) ?? 0) + r.amount));
    added += inserted.length;
    await audit(
      null,
      "counters.accrued",
      { type: "accrual_rule", id: rule.id },
      {
        rule: rule.name,
        counterType: rule.counterType,
        month,
        releaseDate: date,
        total: round2(inserted.reduce((s, r) => s + r.amount, 0)),
        employees: inserted.length,
      },
      actorUserId,
    );
  }
  return added;
}

/**
 * What active rules will still release to one employee in a year, per
 * counter: future release dates in that year (not undone, not yet released,
 * while in service), capped by the rule's maximum per year.
 */
export interface Locked {
  amount: number;
  /** The first upcoming release of any rule on this counter. */
  next: { date: string; amount: number } | null;
}

export async function lockedFor(employeeId: string, year: number): Promise<Map<string, Locked>> {
  const out = new Map<string, Locked>();
  const [person] = await db
    .select({ startDate: schema.employees.startDate, endDate: schema.employees.endDate })
    .from(schema.employees)
    .where(eq(schema.employees.id, employeeId));
  if (!person) return out;
  const rules = await db.select().from(schema.counterAccrualRules).where(eq(schema.counterAccrualRules.active, true));
  const today = todayLocal();
  for (const rule of rules) {
    if (!inScope(rule, employeeId)) continue;
    const from = rule.fromMonth > `${year}-01` ? rule.fromMonth : `${year}-01`;
    if (from > `${year}-12`) continue;
    const done = await db
      .select({ month: schema.counterAccruals.month, amount: schema.counterAccruals.amount })
      .from(schema.counterAccruals)
      .where(
        and(eq(schema.counterAccruals.ruleId, rule.id), eq(schema.counterAccruals.employeeId, employeeId), eq(schema.counterAccruals.year, year)),
      );
    const doneMonths = new Set(done.map((d) => d.month));
    const upcoming = monthsBetween(from, `${year}-12`).filter(
      (m) => !rule.skippedMonths.includes(m) && !doneMonths.has(m) && releaseDate(rule, m) > today && inService(person, releaseDate(rule, m)),
    );
    let pending = rule.amount * upcoming.length;
    if (rule.yearTotal != null) pending = Math.min(pending, Math.max(0, rule.yearTotal - done.reduce((s, d) => s + d.amount, 0)));
    if (pending <= 0) continue;
    const next = { date: releaseDate(rule, upcoming[0]!), amount: round2(Math.min(rule.amount, pending)) };
    const e = out.get(rule.counterType) ?? { amount: 0, next: null };
    e.amount = round2(e.amount + pending);
    if (!e.next || next.date < e.next.date) e.next = next;
    else if (next.date === e.next.date) e.next = { date: next.date, amount: round2(e.next.amount + next.amount) };
    out.set(rule.counterType, e);
  }
  return out;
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
