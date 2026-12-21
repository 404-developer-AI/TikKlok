import {
  DEFAULT_CLOCK_RULES,
  DEFAULT_IP_BLOCKING,
  type ClockRulesSettings,
  DEFAULT_LEAVE_MAIL,
  DEFAULT_PAYROLL_EXPORT,
  type PayrollExportSettings,
  DEFAULT_TIME_CLOCK,
  type IpBlockingSettings,
  type LeaveMailSettings,
  type TimeClockSettings,
} from "@tikklok/shared";
import { eq } from "drizzle-orm";
import { db, schema } from "../db/index.js";

/**
 * Typed access to the `settings` table. All runtime configuration lives here,
 * not in environment files. Secrets are stored encrypted (`*Enc` fields).
 */
export interface GeneralSettings {
  /** The URL users open, e.g. https://tikklok.example.com (TLS ends at the Sophos XGS). */
  publicUrl: string;
  organizationName: string;
}

export interface AuthSettings {
  localLoginEnabled: boolean;
  entra: {
    enabled: boolean;
    tenantId: string;
    clientId: string;
    clientSecretEnc: string | null;
    /** Optional e-mail domains allowed to sign in (empty = any account in the tenant). */
    allowedDomains: string[];
  };
}

export const DEFAULTS = {
  general: { publicUrl: "", organizationName: "TikKlok" } satisfies GeneralSettings,
  auth: {
    localLoginEnabled: true,
    entra: {
      enabled: false,
      tenantId: "",
      clientId: "",
      clientSecretEnc: null,
      allowedDomains: [],
    },
  } satisfies AuthSettings,
  ipBlocking: DEFAULT_IP_BLOCKING,
  timeClock: DEFAULT_TIME_CLOCK,
  leaveMail: DEFAULT_LEAVE_MAIL,
  clockRules: DEFAULT_CLOCK_RULES,
  payrollExport: DEFAULT_PAYROLL_EXPORT,
};

type SettingsMap = {
  general: GeneralSettings;
  auth: AuthSettings;
  ipBlocking: IpBlockingSettings;
  timeClock: TimeClockSettings;
  leaveMail: LeaveMailSettings;
  clockRules: ClockRulesSettings;
  payrollExport: PayrollExportSettings;
};
type SettingKey = keyof SettingsMap;

export async function getSetting<K extends SettingKey>(key: K): Promise<SettingsMap[K]> {
  const [row] = await db.select().from(schema.settings).where(eq(schema.settings.key, key));
  const stored = (row?.value ?? {}) as Partial<SettingsMap[K]>;
  const defaults = DEFAULTS[key] as SettingsMap[K];
  // Shallow merge one level deep so new fields added in later releases get their default.
  const merged: Record<string, unknown> = { ...defaults, ...stored };
  for (const [k, v] of Object.entries(defaults)) {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      merged[k] = { ...v, ...((stored as Record<string, object>)[k] ?? {}) };
    }
  }
  return merged as unknown as SettingsMap[K];
}

export async function setSetting<K extends SettingKey>(
  key: K,
  value: SettingsMap[K],
  actorUserId: string | null,
): Promise<void> {
  await db
    .insert(schema.settings)
    .values({ key, value, updatedBy: actorUserId })
    .onConflictDoUpdate({
      target: schema.settings.key,
      set: { value, updatedBy: actorUserId, updatedAt: new Date() },
    });
}

export function redirectUriFor(publicUrl: string): string {
  return `${publicUrl.replace(/\/+$/, "")}/api/auth/entra/callback`;
}
