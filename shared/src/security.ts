/**
 * Automatic IP blocking: shared types and defaults. See docs/ARCHITECTURE.md
 * ("IP blocking"). The server detects suspicious behaviour per client IP,
 * blocks on its own only for scanner probes from an IP that never signed in,
 * and turns everything else into a proposal an admin decides on.
 */

/** What the detector counts per IP. Never rename a released value: it is stored. */
export const IP_SIGNALS = ["scanner_path", "rate_limited", "csrf_rejected", "failed_login"] as const;
export type IpSignal = (typeof IP_SIGNALS)[number];

export const IP_PROPOSAL_STATUSES = ["open", "blocked", "whitelisted", "dismissed"] as const;
export type IpProposalStatus = (typeof IP_PROPOSAL_STATUSES)[number];

export const IP_RULE_KINDS = ["block", "whitelist"] as const;
export type IpRuleKind = (typeof IP_RULE_KINDS)[number];

export const IP_RULE_SOURCES = ["auto", "admin"] as const;
export type IpRuleSource = (typeof IP_RULE_SOURCES)[number];

/**
 * Paths only a vulnerability scanner asks for. Case-insensitive globs, `*` is
 * any characters. Leave out anything TikKlok serves itself.
 */
export const DEFAULT_SCANNER_PATHS = [
  "/.env*", "*/.env", "/.git/*", "/.svn/*", "/.aws/*", "/.ssh/*", "/.config/*", "/.docker*", "/.DS_Store",
  "*.php", "*.asp", "*.aspx", "*.jsp", "*.cgi", "/wp-*", "/wordpress*", "/xmlrpc*", "/phpmyadmin*", "/pma*",
  "/cgi-bin/*", "/actuator*", "/server-status*", "/vendor/*", "/config.json", "/credentials*.json",
  "/firebase*.json", "/google*.json", "/key.json", "/keyfile.json", "*application_default_credentials.json",
  "/service-account*.json", "/backup*.sql", "/dump*.sql", "*.sql.gz", "/web.config", "/.htaccess", "/.htpasswd",
].join(", ");

export interface IpBlockingSettings {
  /** Off: no detection, proposals or auto-blocks. Existing blocks stay enforced. */
  enabled: boolean;
  /** Rolling window for counting signals, in minutes. */
  windowMinutes: number;
  /** Comma-separated scanner path globs. */
  scannerPaths: string;
  scannerThreshold: number;
  /** Lifetime of an auto-block an admin has not confirmed. */
  autoBlockHours: number;
  rateLimitThreshold: number;
  csrfThreshold: number;
  failedLoginThreshold: number;
}

export const DEFAULT_IP_BLOCKING: IpBlockingSettings = {
  enabled: true,
  windowMinutes: 10,
  scannerPaths: DEFAULT_SCANNER_PATHS,
  scannerThreshold: 2,
  autoBlockHours: 24,
  rateLimitThreshold: 100,
  csrfThreshold: 10,
  failedLoginThreshold: 10,
};

export const IP_BLOCKING_LIMITS = {
  windowMinutes: { min: 1, max: 1440 },
  threshold: { min: 1, max: 10_000 },
  autoBlockHours: { min: 1, max: 24 * 90 },
  scannerPathsLength: 8000,
  reasonLength: 300,
} as const;

/** What a proposal keeps as evidence. Never a typed user name or password. */
export interface IpEvidence {
  counts: Partial<Record<IpSignal, number>>;
  /** Up to 10 scanner paths that were asked for. */
  samplePaths: string[];
}

export interface IpProposalDto {
  id: number;
  ip: string;
  status: IpProposalStatus;
  autoBlocked: boolean;
  /** True while the auto-block of this proposal is still in force. */
  autoBlockActive: boolean;
  autoBlockExpiresAt: string | null;
  reasons: IpSignal[];
  evidence: IpEvidence;
  /** This IP has signed in successfully before: blocking needs an extra confirmation. */
  knownLogin: boolean;
  firstSeenAt: string;
  lastSeenAt: string;
}

export interface IpRuleDto {
  ip: string;
  kind: IpRuleKind;
  source: IpRuleSource;
  reason: string | null;
  createdAt: string;
  /** Display name of the admin; null for an automatic block. */
  createdBy: string | null;
  /** null = permanent. */
  expiresAt: string | null;
  hitCount: number;
  lastHitAt: string | null;
  /** Loopback or the reverse proxy: the rule is kept but never enforced. */
  protected: boolean;
}

export interface SecurityOverviewDto {
  settings: IpBlockingSettings;
  proposals: IpProposalDto[];
  rules: IpRuleDto[];
  /** The IP the server sees for this request; it can never be blocked. */
  yourIp: string;
  /**
   * False in production without TRUST_PROXY: every request may seem to come
   * from the reverse proxy, so automatic blocks are off.
   */
  proxyConfigured: boolean;
}
