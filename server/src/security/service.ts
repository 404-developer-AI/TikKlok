/**
 * The database half of IP blocking: turning observations into proposals and
 * auto-blocks, the admin decisions, and the minute job that reloads rules and
 * writes hit counts. See docs/ARCHITECTURE.md ("IP blocking").
 */
import type {
  IpBlockingSettings,
  IpEvidence,
  IpProposalDto,
  IpRuleDto,
  IpRuleKind,
  IpSignal,
  SecurityOverviewDto,
} from "@tikklok/shared";
import { and, desc, eq, inArray, lt, sql } from "drizzle-orm";
import type { FastifyBaseLogger, FastifyRequest } from "fastify";
import { config } from "../config.js";
import { db, schema } from "../db/index.js";
import { audit } from "../lib/audit.js";
import { badRequest, conflict } from "../lib/errors.js";
import { getSetting, setSetting } from "../lib/settings.js";
import {
  applyIpSettings,
  currentIpSettings,
  forgetIp,
  onObservation,
  pruneDetector,
  replaceRules,
  returnHits,
  ruleFor,
  setRule,
  takeHits,
  type Observation,
  type RuleEntry,
} from "./detector.js";
import { isProtectedIp, normalizeIp } from "./ip.js";

/** Audit actions that mean "signed in". Keep in step with audit_log_login_ip_idx in db/schema.ts. */
export const LOGIN_SUCCESS_ACTIONS = ["auth.login", "setup.completed"] as const;

const { securityIpProposals: proposals, securityIpRules: rules } = schema;

/**
 * In production without TRUST_PROXY the server cannot see the real client
 * behind the Sophos XGS, so it never blocks on its own (proposals still come).
 */
const proxyConfigured = !config.isProd || Boolean(config.trustProxy);

/** Has anyone ever signed in from this IP? One indexed query. */
export async function hasSignedIn(ip: string): Promise<boolean> {
  const forms = ip.includes(":") ? [ip] : [ip, `::ffff:${ip}`];
  const [row] = await db
    .select({ one: sql<number>`1` })
    .from(schema.auditLog)
    .where(and(inArray(schema.auditLog.action, [...LOGIN_SUCCESS_ACTIONS]), inArray(schema.auditLog.ip, forms)))
    .limit(1);
  return Boolean(row);
}

// --- Rules ------------------------------------------------------------------

function entryOf(r: typeof rules.$inferSelect): RuleEntry {
  return { kind: r.kind as IpRuleKind, source: r.source as RuleEntry["source"], expiresAt: r.expiresAt ? r.expiresAt.getTime() : null };
}

interface RuleInput {
  ip: string;
  kind: IpRuleKind;
  source: "auto" | "admin";
  reason: string | null;
  proposalId: number | null;
  createdBy: string | null;
  expiresAt: Date | null;
}

/** Insert or replace the rule for an IP; the hit count starts again when the kind changes. */
async function upsertRule(input: RuleInput): Promise<void> {
  await db
    .insert(rules)
    .values({ ...input, createdAt: new Date() })
    .onConflictDoUpdate({
      target: rules.ip,
      set: {
        kind: input.kind,
        source: input.source,
        reason: input.reason,
        proposalId: input.proposalId,
        createdBy: input.createdBy,
        createdAt: new Date(),
        expiresAt: input.expiresAt,
        hitCount: sql`CASE WHEN ${rules.kind} = ${input.kind} THEN ${rules.hitCount} ELSE 0 END`,
        lastHitAt: sql`CASE WHEN ${rules.kind} = ${input.kind} THEN ${rules.lastHitAt} ELSE NULL END`,
      },
    });
  setRule(input.ip, { kind: input.kind, source: input.source, expiresAt: input.expiresAt?.getTime() ?? null });
}

/**
 * Reload settings and rules from the database and drop expired auto-blocks.
 * On a database error the rules already in memory stay in force.
 */
export async function reloadIpBlocking(log: FastifyBaseLogger): Promise<void> {
  try {
    applyIpSettings(await getSetting("ipBlocking"));
    await db.delete(rules).where(and(eq(rules.source, "auto"), lt(rules.expiresAt, new Date())));
    const rows = await db.select().from(rules);
    replaceRules(new Map(rows.map((r) => [r.ip, entryOf(r)])));
  } catch (err) {
    log.warn({ err }, "IP blocking: reload failed; keeping the rules in memory");
  }
}

async function flushHits(log: FastifyBaseLogger): Promise<void> {
  const batch = takeHits();
  if (batch.size === 0) return;
  try {
    for (const [ip, h] of batch) {
      await db
        .update(rules)
        .set({ hitCount: sql`${rules.hitCount} + ${h.count}`, lastHitAt: new Date(h.last) })
        .where(eq(rules.ip, ip));
    }
  } catch (err) {
    returnHits(batch);
    log.warn({ err }, "IP blocking: writing hit counts failed; will retry");
  }
}

/** Load once before the server listens, then refresh every minute. */
export async function startIpBlocking(log: FastifyBaseLogger): Promise<void> {
  onObservation(handleObservation, (err) => log.error({ err }, "IP blocking: handling an observation failed"));
  await reloadIpBlocking(log);
  setInterval(() => {
    pruneDetector();
    void flushHits(log).then(() => reloadIpBlocking(log));
  }, 60_000).unref();
}

// --- Observations (worker side) --------------------------------------------

function mergeEvidence(old: IpEvidence | null, o: Observation): IpEvidence {
  const counts = { ...(old?.counts ?? {}) };
  counts[o.signal] = (counts[o.signal] ?? 0) + o.count;
  const samplePaths = [...(old?.samplePaths ?? [])];
  for (const p of o.samplePaths) if (samplePaths.length < 10 && !samplePaths.includes(p)) samplePaths.push(p);
  return { counts, samplePaths };
}

async function handleObservation(o: Observation): Promise<void> {
  const knownLogin = await hasSignedIn(o.ip);
  const [open] = await db.select().from(proposals).where(and(eq(proposals.ip, o.ip), eq(proposals.status, "open")));
  let proposalId: number;
  if (open) {
    const reasons = open.reasons.includes(o.signal) ? open.reasons : [...open.reasons, o.signal];
    await db
      .update(proposals)
      .set({ reasons, evidence: mergeEvidence(open.evidence as IpEvidence, o), knownLogin, lastSeenAt: new Date(o.at) })
      .where(eq(proposals.id, open.id));
    proposalId = open.id;
  } else {
    const [row] = await db
      .insert(proposals)
      .values({
        ip: o.ip,
        reasons: [o.signal],
        evidence: mergeEvidence(null, o),
        knownLogin,
        firstSeenAt: new Date(o.firstAt),
        lastSeenAt: new Date(o.at),
      })
      .returning({ id: proposals.id });
    proposalId = row!.id;
  }

  // The one case that is blocked without an admin: scanner probes from an IP
  // that never signed in. Temporary; an admin confirms or it lapses.
  if (!proxyConfigured || o.signal !== "scanner_path" || knownLogin || isProtectedIp(o.ip) || ruleFor(o.ip)) return;
  const settings = currentIpSettings();
  const expiresAt = new Date(Date.now() + settings.autoBlockHours * 3_600_000);
  await upsertRule({ ip: o.ip, kind: "block", source: "auto", reason: null, proposalId, createdBy: null, expiresAt });
  await db.update(proposals).set({ autoBlocked: true }).where(eq(proposals.id, proposalId));
  await audit(null, "security.ip_auto_blocked", { type: "ip", id: o.ip }, {
    proposalId,
    hours: settings.autoBlockHours,
    paths: o.samplePaths,
  });
}

// --- Admin side -------------------------------------------------------------

/** The guards every block goes through, also for an IP typed by hand. */
async function assertBlockable(req: FastifyRequest, ip: string, confirmKnownLogins: boolean): Promise<void> {
  if (isProtectedIp(ip)) throw conflict("ipProtected", "ip_protected");
  if (ip === normalizeIp(req.ip)) throw conflict("ipOwn", "own_ip");
  if (!confirmKnownLogins && (await hasSignedIn(ip))) throw conflict("ipKnownLogins", "known_logins");
}

async function openProposal(id: number) {
  const [p] = await db.select().from(proposals).where(eq(proposals.id, id));
  if (!p || p.status !== "open") throw conflict("proposalDecided", "proposal_decided");
  return p;
}

async function closeProposal(id: number, status: "blocked" | "whitelisted" | "dismissed", userId: string): Promise<void> {
  await db.update(proposals).set({ status, decidedAt: new Date(), decidedBy: userId }).where(eq(proposals.id, id));
}

export async function decideProposal(
  req: FastifyRequest,
  id: number,
  decision: "block" | "whitelist" | "dismiss",
  confirmKnownLogins: boolean,
): Promise<void> {
  const p = await openProposal(id);
  const userId = req.user!.id;
  const details = { proposalId: id, reasons: p.reasons, evidence: p.evidence };
  if (decision === "block") {
    await assertBlockable(req, p.ip, confirmKnownLogins);
    await upsertRule({ ip: p.ip, kind: "block", source: "admin", reason: null, proposalId: id, createdBy: userId, expiresAt: null });
    await closeProposal(id, "blocked", userId);
    await audit(req, "security.ip_blocked", { type: "ip", id: p.ip }, { ...details, knownLogin: p.knownLogin });
  } else if (decision === "whitelist") {
    await upsertRule({ ip: p.ip, kind: "whitelist", source: "admin", reason: null, proposalId: id, createdBy: userId, expiresAt: null });
    await closeProposal(id, "whitelisted", userId);
    await audit(req, "security.ip_whitelisted", { type: "ip", id: p.ip }, details);
  } else {
    // Dismiss lifts a pending auto-block only, never a block an admin made.
    const rule = ruleFor(p.ip);
    const liftAuto = rule?.kind === "block" && rule.source === "auto";
    if (liftAuto) {
      await db.delete(rules).where(and(eq(rules.ip, p.ip), eq(rules.source, "auto")));
      setRule(p.ip, null);
    }
    await closeProposal(id, "dismissed", userId);
    await audit(req, "security.proposal_dismissed", { type: "ip", id: p.ip }, { ...details, autoBlockLifted: liftAuto });
  }
  forgetIp(p.ip);
}

export async function addRule(
  req: FastifyRequest,
  input: { ip: string; kind: IpRuleKind; reason: string | null; confirmKnownLogins: boolean },
): Promise<string> {
  const ip = normalizeIp(input.ip);
  if (!ip) throw badRequest("ipInvalid", undefined, "ip_invalid");
  if (input.kind === "block") await assertBlockable(req, ip, input.confirmKnownLogins);
  const [before] = await db.select().from(rules).where(eq(rules.ip, ip));
  await upsertRule({ ip, kind: input.kind, source: "admin", reason: input.reason, proposalId: null, createdBy: req.user!.id, expiresAt: null });
  // An open proposal for this IP is settled by the rule.
  const [open] = await db.select().from(proposals).where(and(eq(proposals.ip, ip), eq(proposals.status, "open")));
  if (open) await closeProposal(open.id, input.kind === "block" ? "blocked" : "whitelisted", req.user!.id);
  await audit(req, "security.rule_added", { type: "ip", id: ip }, {
    before: before ? { kind: before.kind, source: before.source, expiresAt: before.expiresAt } : null,
    after: { kind: input.kind, reason: input.reason },
  });
  forgetIp(ip);
  return ip;
}

export async function removeRule(req: FastifyRequest, rawIp: string): Promise<boolean> {
  const ip = normalizeIp(rawIp);
  if (!ip) throw badRequest("ipInvalid", undefined, "ip_invalid");
  const [before] = await db.delete(rules).where(eq(rules.ip, ip)).returning();
  setRule(ip, null);
  if (!before) return false;
  await audit(req, "security.rule_removed", { type: "ip", id: ip }, {
    before: { kind: before.kind, source: before.source, reason: before.reason, hitCount: before.hitCount },
  });
  return true;
}

export async function saveIpSettings(req: FastifyRequest, next: IpBlockingSettings): Promise<void> {
  const before = await getSetting("ipBlocking");
  await setSetting("ipBlocking", next, req.user!.id);
  applyIpSettings(next);
  const changed = Object.fromEntries(
    (Object.keys(next) as (keyof IpBlockingSettings)[])
      .filter((k) => before[k] !== next[k])
      .map((k) => [k, { before: before[k], after: next[k] }]),
  );
  if (Object.keys(changed).length) await audit(req, "security.settings_changed", { type: "settings", id: "ipBlocking" }, changed);
}

export async function openProposalCount(): Promise<number> {
  const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(proposals).where(eq(proposals.status, "open"));
  return row?.n ?? 0;
}

export async function securityOverview(req: FastifyRequest): Promise<SecurityOverviewDto> {
  const [settings, openRows, ruleRows] = await Promise.all([
    getSetting("ipBlocking"),
    db.select().from(proposals).where(eq(proposals.status, "open")).orderBy(desc(proposals.lastSeenAt)).limit(500),
    db
      .select({ rule: rules, createdBy: schema.users.displayName })
      .from(rules)
      .leftJoin(schema.users, eq(schema.users.id, rules.createdBy))
      .orderBy(desc(rules.createdAt)),
  ]);
  const now = Date.now();
  const byIp = new Map(ruleRows.map((r) => [r.rule.ip, r.rule]));
  const proposalDtos: IpProposalDto[] = openRows.map((p) => {
    const rule = byIp.get(p.ip);
    const auto = rule && rule.kind === "block" && rule.source === "auto" ? rule : null;
    return {
      id: p.id,
      ip: p.ip,
      status: "open",
      autoBlocked: p.autoBlocked,
      autoBlockActive: Boolean(auto && auto.expiresAt && auto.expiresAt.getTime() > now),
      autoBlockExpiresAt: auto?.expiresAt?.toISOString() ?? null,
      reasons: p.reasons as IpSignal[],
      evidence: (p.evidence ?? { counts: {}, samplePaths: [] }) as IpEvidence,
      knownLogin: p.knownLogin,
      firstSeenAt: p.firstSeenAt.toISOString(),
      lastSeenAt: p.lastSeenAt.toISOString(),
    };
  });
  const ruleDtos: IpRuleDto[] = ruleRows.map(({ rule: r, createdBy }) => ({
    ip: r.ip,
    kind: r.kind as IpRuleKind,
    source: r.source as IpRuleDto["source"],
    reason: r.reason,
    createdAt: r.createdAt.toISOString(),
    createdBy: createdBy ?? null,
    expiresAt: r.expiresAt?.toISOString() ?? null,
    hitCount: r.hitCount,
    lastHitAt: r.lastHitAt?.toISOString() ?? null,
    protected: isProtectedIp(r.ip),
  }));
  return { settings, proposals: proposalDtos, rules: ruleDtos, yourIp: normalizeIp(req.ip) ?? req.ip, proxyConfigured };
}
