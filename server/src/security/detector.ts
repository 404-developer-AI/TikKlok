/**
 * The in-memory half of IP blocking: the current settings, the rule snapshot
 * the request hook checks, and the per-IP signal counter. Nothing here touches
 * the database, so a request never waits on it. Crossed thresholds go onto a
 * bounded queue that security/service.ts drains.
 */
import { DEFAULT_IP_BLOCKING, type IpBlockingSettings, type IpRuleKind, type IpRuleSource, type IpSignal } from "@tikklok/shared";
import { compileGlobs, matchesAny, type Glob } from "./glob.js";
import { isProtectedIp, normalizeIp } from "./ip.js";

// --- Settings ---------------------------------------------------------------

let settings: IpBlockingSettings = DEFAULT_IP_BLOCKING;
let scannerGlobs: Glob[] = compileGlobs(DEFAULT_IP_BLOCKING.scannerPaths);

export function currentIpSettings(): IpBlockingSettings {
  return settings;
}

export function applyIpSettings(next: IpBlockingSettings): void {
  if (next.scannerPaths !== settings.scannerPaths) scannerGlobs = compileGlobs(next.scannerPaths);
  settings = next;
}

function threshold(signal: IpSignal): number {
  switch (signal) {
    case "scanner_path":
      return settings.scannerThreshold;
    case "rate_limited":
      return settings.rateLimitThreshold;
    case "csrf_rejected":
      return settings.csrfThreshold;
    case "failed_login":
      return settings.failedLoginThreshold;
  }
}

// --- Rule snapshot ----------------------------------------------------------

export interface RuleEntry {
  kind: IpRuleKind;
  source: IpRuleSource;
  /** Epoch ms; null = permanent. */
  expiresAt: number | null;
}

/** Immutable; replaced as a whole so a reader never sees a half-built map. */
let rules: ReadonlyMap<string, RuleEntry> = new Map();
const hits = new Map<string, { count: number; last: number }>();

export function replaceRules(next: Map<string, RuleEntry>): void {
  rules = next;
}

export function setRule(ip: string, entry: RuleEntry | null): void {
  const next = new Map(rules);
  if (entry) next.set(ip, entry);
  else next.delete(ip);
  rules = next;
}

export function ruleFor(ip: string): RuleEntry | undefined {
  return rules.get(ip);
}

function activeBlock(ip: string): boolean {
  const r = rules.get(ip);
  return Boolean(r && r.kind === "block" && (r.expiresAt === null || r.expiresAt > Date.now()) && !isProtectedIp(ip));
}

/** True when the request must get a bare 403. Never true for a protected IP. */
export function isBlocked(rawIp: string): boolean {
  if (rules.size === 0) return false;
  const ip = normalizeIp(rawIp);
  return ip !== null && activeBlock(ip);
}

/** Counted in memory; service.ts writes the totals once a minute. */
export function countHit(rawIp: string): void {
  const ip = normalizeIp(rawIp);
  if (!ip) return;
  const h = hits.get(ip);
  if (h) {
    h.count++;
    h.last = Date.now();
  } else if (hits.size < 50_000) {
    hits.set(ip, { count: 1, last: Date.now() });
  }
}

export function takeHits(): Map<string, { count: number; last: number }> {
  const copy = new Map(hits);
  hits.clear();
  return copy;
}

export function returnHits(back: Map<string, { count: number; last: number }>): void {
  for (const [ip, h] of back) {
    const cur = hits.get(ip);
    if (cur) {
      cur.count += h.count;
      cur.last = Math.max(cur.last, h.last);
    } else hits.set(ip, h);
  }
}

// --- Detector ---------------------------------------------------------------

export interface Observation {
  ip: string;
  signal: IpSignal;
  count: number;
  samplePaths: string[];
  firstAt: number;
  at: number;
}

interface Tracked {
  signals: Partial<Record<IpSignal, number[]>>;
  paths: string[];
  last: number;
}

const MAX_TRACKED = 20_000;
const MAX_QUEUE = 1_000;
const tracked = new Map<string, Tracked>();
const queue: Observation[] = [];
let handler: ((o: Observation) => Promise<void>) | null = null;
let onHandlerError: (err: unknown) => void = () => {};
let draining = false;

export function onObservation(fn: (o: Observation) => Promise<void>, onError: (err: unknown) => void): void {
  handler = fn;
  onHandlerError = onError;
}

/** A request path only a scanner asks for (query string ignored). */
export function isScannerPath(url: string): boolean {
  if (!settings.enabled || scannerGlobs.length === 0) return false;
  const path = url.split("?", 1)[0] ?? "";
  if (matchesAny(scannerGlobs, path)) return true;
  try {
    const decoded = decodeURIComponent(path);
    return decoded !== path && matchesAny(scannerGlobs, decoded);
  } catch {
    return false;
  }
}

/** Counts one signal for an IP. Cheap, synchronous and never throws. */
export function recordSignal(rawIp: string | null | undefined, signal: IpSignal, path?: string): void {
  if (!settings.enabled) return;
  const ip = normalizeIp(rawIp);
  if (!ip || isProtectedIp(ip)) return;
  const rule = rules.get(ip);
  if (rule?.kind === "whitelist" || activeBlock(ip)) return;

  const now = Date.now();
  let t = tracked.get(ip);
  if (!t) {
    if (tracked.size >= MAX_TRACKED) pruneDetector();
    if (tracked.size >= MAX_TRACKED) return;
    t = { signals: {}, paths: [], last: now };
    tracked.set(ip, t);
  }
  t.last = now;
  const since = now - settings.windowMinutes * 60_000;
  const list = (t.signals[signal] ??= []);
  while (list.length && list[0]! < since) list.shift();
  list.push(now);
  if (path && t.paths.length < 10) {
    const p = path.slice(0, 200);
    if (!t.paths.includes(p)) t.paths.push(p);
  }

  if (list.length >= threshold(signal)) {
    enqueue({ ip, signal, count: list.length, samplePaths: signal === "scanner_path" ? [...t.paths] : [], firstAt: list[0]!, at: now });
    // Start counting again, so the next proposal update needs a new burst.
    t.signals[signal] = [];
    if (signal === "scanner_path") t.paths = [];
  }
}

/** Forget what was counted for an IP (after an admin decided on it). */
export function forgetIp(ip: string): void {
  tracked.delete(ip);
}

export function pruneDetector(): void {
  const since = Date.now() - settings.windowMinutes * 60_000;
  for (const [ip, t] of tracked) if (t.last < since) tracked.delete(ip);
}

function enqueue(o: Observation): void {
  if (queue.length >= MAX_QUEUE) return;
  queue.push(o);
  void drain();
}

async function drain(): Promise<void> {
  if (draining || !handler) return;
  draining = true;
  try {
    while (queue.length) {
      const o = queue.shift()!;
      try {
        await handler(o);
      } catch (err) {
        onHandlerError(err);
      }
    }
  } finally {
    draining = false;
  }
}
