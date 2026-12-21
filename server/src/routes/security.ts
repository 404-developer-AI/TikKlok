/**
 * IP blocking: open proposals, the rule list and the detection settings.
 * The work is done in security/service.ts; this file checks input and permissions.
 */
import { IP_BLOCKING_LIMITS as L, IP_RULE_KINDS, type SecurityOverviewDto } from "@tikklok/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { assertPermission, requirePermission } from "../auth/rbac.js";
import { addRule, decideProposal, openProposalCount, removeRule, saveIpSettings, securityOverview } from "../security/service.js";

const ProposalParams = z.object({ id: z.coerce.number().int().positive() });
const DecisionParams = ProposalParams.extend({ decision: z.enum(["block", "whitelist", "dismiss"]) });
const DecisionBody = z.object({ confirmKnownLogins: z.boolean().optional() }).optional();
const RuleParams = z.object({ ip: z.string().min(1).max(100) });

const RuleBody = z.object({
  ip: z.string().trim().min(1, "ipInvalid").max(100, "ipInvalid"),
  kind: z.enum(IP_RULE_KINDS, "pickFromList"),
  reason: z.string().trim().max(L.reasonLength).optional(),
  confirmKnownLogins: z.boolean().optional(),
});

const threshold = z.number().int().min(L.threshold.min, "thresholdRange").max(L.threshold.max, "thresholdRange");
const SettingsBody = z.object({
  enabled: z.boolean(),
  windowMinutes: z.number().int().min(L.windowMinutes.min, "windowRange").max(L.windowMinutes.max, "windowRange"),
  scannerPaths: z.string().max(L.scannerPathsLength, "scannerPathsTooLong"),
  scannerThreshold: threshold,
  autoBlockHours: z.number().int().min(L.autoBlockHours.min, "autoBlockRange").max(L.autoBlockHours.max, "autoBlockRange"),
  rateLimitThreshold: threshold,
  csrfThreshold: threshold,
  failedLoginThreshold: threshold,
});

/** Normalise the list: trimmed, one space after each comma, no empty entries. */
function cleanPaths(list: string): string {
  return list
    .split(/[,\n]/)
    .map((p) => p.trim())
    .filter(Boolean)
    .join(", ");
}

export const securityRoutes: FastifyPluginAsync = async (app) => {
  app.get("/api/security", { preHandler: requirePermission("security.view") }, async (req): Promise<SecurityOverviewDto> => {
    await assertPermission(req.user!.id, "security.view");
    return securityOverview(req);
  });

  // For the badge in the menu.
  app.get("/api/security/open-count", { preHandler: requirePermission("security.view") }, async (req) => {
    await assertPermission(req.user!.id, "security.view");
    return { count: await openProposalCount() };
  });

  app.post("/api/security/proposals/:id/:decision", { preHandler: requirePermission("security.manage") }, async (req) => {
    await assertPermission(req.user!.id, "security.manage");
    const { id, decision } = DecisionParams.parse(req.params);
    const body = DecisionBody.parse(req.body);
    await decideProposal(req, id, decision, body?.confirmKnownLogins === true);
    return { ok: true };
  });

  app.post("/api/security/rules", { preHandler: requirePermission("security.manage") }, async (req) => {
    await assertPermission(req.user!.id, "security.manage");
    const body = RuleBody.parse(req.body);
    const ip = await addRule(req, {
      ip: body.ip,
      kind: body.kind,
      reason: body.reason || null,
      confirmKnownLogins: body.confirmKnownLogins === true,
    });
    return { ok: true, ip };
  });

  app.delete("/api/security/rules/:ip", { preHandler: requirePermission("security.manage") }, async (req) => {
    await assertPermission(req.user!.id, "security.manage");
    const { ip } = RuleParams.parse(req.params);
    await removeRule(req, ip);
    return { ok: true };
  });

  app.put("/api/security/settings", { preHandler: requirePermission("security.manage") }, async (req) => {
    await assertPermission(req.user!.id, "security.manage");
    const body = SettingsBody.parse(req.body);
    const settings = { ...body, scannerPaths: cleanPaths(body.scannerPaths) };
    await saveIpSettings(req, settings);
    return { ok: true, settings };
  });
};
