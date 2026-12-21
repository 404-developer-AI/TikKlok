/**
 * Automatic clock-out: a clock that is still open at the configured time of day
 * (default 22:00, Europe/Brussels) is closed with an automatic clock-out. That
 * punch only closes the clock; the day is marked "not clocked out" until the
 * employee or HR fills in the real end time.
 */
import { localParts, zonedInstant } from "@tikklok/shared";
import { sql } from "drizzle-orm";
import type { FastifyBaseLogger } from "fastify";
import { db, schema } from "../db/index.js";
import { audit } from "../lib/audit.js";
import { getSetting } from "../lib/settings.js";

interface OpenClock {
  employee_id: string;
  at: Date;
  next_at: Date | null;
}

/** Only clock-ins of the last weeks are looked at, so the query stays small. */
const LOOK_BACK_DAYS = 35;

/** When the open clock of a clock-in closes: the cut-off of that day, or the end of the day for a later clock-in. */
export function autoCloseAt(clockIn: Date, cutoff: string): Date {
  const { date } = localParts(clockIn);
  const atCutoff = zonedInstant(date, cutoff);
  return clockIn < atCutoff ? atCutoff : zonedInstant(date, "23:59");
}

export async function runAutoClockOut(now = new Date()): Promise<number> {
  const settings = await getSetting("timeClock");
  if (!settings.autoClockOut) return 0;
  // Every clock-in that is not followed by a clock-out: followed by another
  // clock-in (the server was down at the cut-off) or by nothing.
  const result = await db.execute(sql`
    SELECT employee_id, at, next_at FROM (
      SELECT employee_id, at, kind,
             lead(kind) OVER w AS next_kind,
             lead(at) OVER w AS next_at
      FROM time_punches
      WHERE at > now() - make_interval(days => ${LOOK_BACK_DAYS})
      WINDOW w AS (PARTITION BY employee_id ORDER BY at)
    ) p
    WHERE kind = 'in' AND (next_kind IS NULL OR next_kind = 'in')`);
  const open = (result.rows as unknown as OpenClock[]).map((r) => ({
    employeeId: r.employee_id,
    at: new Date(r.at),
    nextAt: r.next_at ? new Date(r.next_at) : null,
  }));
  let closed = 0;
  for (const o of open) {
    let closeAt = autoCloseAt(o.at, settings.autoClockOutTime);
    if (now < closeAt) continue;
    // Never after the next clock-in.
    if (o.nextAt && closeAt >= o.nextAt) closeAt = new Date(o.nextAt.getTime() - 60_000);
    if (closeAt <= o.at) continue;
    const inserted = await db.transaction(async (tx) => {
      // One run at a time per employee; then check nothing was punched in between.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${o.employeeId}))`);
      const between = (
        await tx.execute(sql`SELECT 1 FROM time_punches WHERE employee_id = ${o.employeeId} AND at > ${o.at} AND at <= ${closeAt} LIMIT 1`)
      ).rows;
      if (between.length) return false;
      // An approved day stays as it was approved.
      const approved = (
        await tx.execute(
          sql`SELECT 1 FROM time_days WHERE employee_id = ${o.employeeId} AND date = ${localParts(o.at).date} AND approved_at IS NOT NULL`,
        )
      ).rows;
      if (approved.length) return false;
      await tx.insert(schema.timePunches).values({ employeeId: o.employeeId, at: closeAt, kind: "out", auto: true });
      return true;
    });
    if (!inserted) continue;
    closed++;
    const local = localParts(closeAt);
    await audit(null, "time.auto_clock_out", { type: "employee", id: o.employeeId }, { date: local.date, at: local.time });
  }
  return closed;
}

export function startAutoClockOut(log: FastifyBaseLogger): void {
  const tick = () =>
    void runAutoClockOut()
      .then((n) => n > 0 && log.info({ closed: n }, "Automatic clock-out closed open clocks"))
      .catch((err) => log.error({ err }, "Automatic clock-out failed"));
  setTimeout(tick, 5_000).unref();
  setInterval(tick, 60_000).unref();
}
