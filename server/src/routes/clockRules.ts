/**
 * Clock rules (Planning → Time clock): how clock times become calculation
 * times. Stored as one setting; applied in `computeDay` (time/model.ts).
 */
import { CLOCK_RULE_LIMITS as L, isTimeOfDay, minutesOf, type ClockRulesSettings, type Weekday } from "@tikklok/shared";
import { inArray } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { assertPermission, requirePermission } from "../auth/rbac.js";
import { db, schema } from "../db/index.js";
import { audit } from "../lib/audit.js";
import { badRequest } from "../lib/errors.js";
import { getSetting, setSetting } from "../lib/settings.js";

const time = z.string().refine(isTimeOfDay, "timeInvalid");

const Rule = z
  .object({
    id: z.uuid(),
    name: z.string().trim().min(1, "clockRuleName").max(L.nameLength),
    active: z.boolean(),
    kind: z.enum(["in", "out"]),
    from: time,
    to: time,
    weekdays: z.array(z.number().int().min(1).max(7)).max(7),
    action: z.enum(["set", "exact", "round_up", "round_down", "round_nearest"]),
    setTime: time.nullable(),
    stepMinutes: z.number().int().nullable(),
    scope: z.enum(["all", "only", "except"]),
    employeeIds: z.array(z.uuid()).max(L.employees),
  })
  .superRefine((r, ctx) => {
    if (minutesOf(r.to) < minutesOf(r.from)) ctx.addIssue({ code: "custom", message: "clockRuleWindow" });
    if (r.action === "set" && !r.setTime) ctx.addIssue({ code: "custom", message: "clockRuleSetTime" });
    if (r.action.startsWith("round") && (r.stepMinutes === null || r.stepMinutes < L.stepMin || r.stepMinutes > L.stepMax)) {
      ctx.addIssue({ code: "custom", message: "clockRuleStep" });
    }
    if (r.scope !== "all" && !r.employeeIds.length) ctx.addIssue({ code: "custom", message: "clockRuleEmployees" });
  });

const Body = z.object({ rules: z.array(Rule).max(L.rules, "tooManyClockRules") });

export const clockRuleRoutes: FastifyPluginAsync = async (app) => {
  app.get("/api/planning/clock-rules", { preHandler: requirePermission("planning.view") }, async (req): Promise<ClockRulesSettings> => {
    await assertPermission(req.user!.id, "planning.view");
    return getSetting("clockRules");
  });

  app.put("/api/planning/clock-rules", { preHandler: requirePermission("planning.manage") }, async (req): Promise<ClockRulesSettings> => {
    await assertPermission(req.user!.id, "planning.manage");
    const parsed = Body.parse(req.body);
    // Keep only what the action uses, so the stored rule says exactly what it does.
    const body: ClockRulesSettings = {
      rules: parsed.rules.map((r) => ({
        ...r,
        weekdays: [...new Set(r.weekdays as Weekday[])].sort(),
        setTime: r.action === "set" ? r.setTime : null,
        stepMinutes: r.action.startsWith("round") ? r.stepMinutes : null,
        employeeIds: r.scope === "all" ? [] : [...new Set(r.employeeIds)],
      })),
    };
    const ids = [...new Set(body.rules.flatMap((r) => r.employeeIds))];
    if (ids.length) {
      const found = await db.select({ id: schema.employees.id }).from(schema.employees).where(inArray(schema.employees.id, ids));
      if (found.length !== ids.length) throw badRequest("clockRuleEmployeeUnknown");
    }
    const before = await getSetting("clockRules");
    await setSetting("clockRules", body, req.user!.id);
    await audit(req, "settings.clock_rules_changed", { type: "settings", id: "clockRules" }, { before, after: body });
    return body;
  });
};
