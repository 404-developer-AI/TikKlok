/**
 * Clock rules: how a clock-in or clock-out time becomes the calculation start
 * or end. The admin builds the list; nothing is fixed in code. The first
 * active rule that matches (kind, time window, weekday, employee) decides; no
 * match = the clock time itself. A manual correction always wins, and an
 * approved day keeps the times it had when it was approved.
 * See docs/ARCHITECTURE.md ("Clock rules").
 */
import { hhmmOf, minutesOf, type Weekday } from "./planning.js";

export type ClockRuleKind = "in" | "out";

export type ClockRuleAction =
  /** Use a fixed time (e.g. clocked in 08:15–08:30 -> 08:30). */
  | "set"
  /** Keep the clock time (e.g. to stop later rules from matching). */
  | "exact"
  /** Round up to the next step (08:37 -> 08:45 with 15). */
  | "round_up"
  /** Round down to the previous step (16:52 -> 16:45 with 15). */
  | "round_down"
  /** Round to the nearest step. */
  | "round_nearest";

export type ClockRuleScope = "all" | "only" | "except";

export interface ClockRule {
  id: string;
  name: string;
  active: boolean;
  kind: ClockRuleKind;
  /** "HH:MM", both ends included. */
  from: string;
  to: string;
  /** ISO weekdays; empty = every day. */
  weekdays: Weekday[];
  action: ClockRuleAction;
  /** For `set`. */
  setTime: string | null;
  /** For the round actions, in minutes. */
  stepMinutes: number | null;
  scope: ClockRuleScope;
  /** Employees for `only` and `except`. */
  employeeIds: string[];
}

export interface ClockRulesSettings {
  rules: ClockRule[];
}

export const DEFAULT_CLOCK_RULES: ClockRulesSettings = { rules: [] };

export const CLOCK_RULE_LIMITS = {
  rules: 50,
  nameLength: 80,
  employees: 500,
  stepMin: 1,
  stepMax: 60,
} as const;

export interface ClockRuleResult {
  time: string;
  /** Name of the rule that changed the time; null when no rule matched. */
  rule: string | null;
}

/** Does a rule apply to this employee on this weekday? */
export function ruleAppliesTo(rule: ClockRule, employeeId: string, weekday: Weekday): boolean {
  if (!rule.active) return false;
  if (rule.weekdays.length && !rule.weekdays.includes(weekday)) return false;
  if (rule.scope === "only") return rule.employeeIds.includes(employeeId);
  if (rule.scope === "except") return !rule.employeeIds.includes(employeeId);
  return true;
}

function round(minutes: number, step: number, how: "up" | "down" | "nearest"): number {
  const f = how === "up" ? Math.ceil : how === "down" ? Math.floor : Math.round;
  return Math.min(23 * 60 + 59, Math.max(0, f(minutes / step) * step));
}

/** The calculation time for a clock time: the first matching rule, else the clock time. */
export function applyClockRules(
  rules: readonly ClockRule[],
  kind: ClockRuleKind,
  time: string,
  employeeId: string,
  weekday: Weekday,
): ClockRuleResult {
  const m = minutesOf(time);
  for (const r of rules) {
    if (r.kind !== kind || !ruleAppliesTo(r, employeeId, weekday)) continue;
    if (m < minutesOf(r.from) || m > minutesOf(r.to)) continue;
    const step = r.stepMinutes ?? 15;
    const out =
      r.action === "set" && r.setTime
        ? r.setTime
        : r.action === "round_up"
          ? hhmmOf(round(m, step, "up"))
          : r.action === "round_down"
            ? hhmmOf(round(m, step, "down"))
            : r.action === "round_nearest"
              ? hhmmOf(round(m, step, "nearest"))
              : time;
    return { time: out, rule: out === time ? null : r.name };
  }
  return { time, rule: null };
}
