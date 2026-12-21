/**
 * Bootstrap configuration: only what the app needs before it can reach the
 * database. Everything else (public URL, Entra ID, organization name) lives in
 * the `settings` table and is managed in the UI.
 *
 * Production: /etc/tikklok/tikklok.env, written by the installer (never in git).
 * Development: .env in the repository root (git-ignored), see .env.example.
 */
import { existsSync } from "node:fs";
import { resolve } from "node:path";

const isProd = process.env.NODE_ENV === "production";

if (!isProd) {
  const devEnv = resolve(import.meta.dirname, "../../.env");
  if (existsSync(devEnv)) process.loadEnvFile(devEnv);
}

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `${name} is not set. In production it comes from /etc/tikklok/tikklok.env; in development copy .env.example to .env.`,
    );
  }
  return value;
}

function parseKey(raw: string): Buffer {
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) {
    throw new Error("APP_ENCRYPTION_KEY must be 32 bytes, base64-encoded (openssl rand -base64 32).");
  }
  return key;
}

/** TRUST_PROXY: comma-separated IPs/CIDRs of the reverse proxy (the Sophos XGS). */
function parseTrustProxy(raw: string | undefined): string[] | false {
  const list = (raw ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return list.length ? list : false;
}

export const config = {
  isProd,
  port: Number(process.env.PORT ?? 8080),
  host: process.env.HOST ?? "0.0.0.0",
  databaseUrl: required("DATABASE_URL"),
  encryptionKey: parseKey(required("APP_ENCRYPTION_KEY")),
  setupToken: process.env.SETUP_TOKEN || null,
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
  cookieSecure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === "true" : isProd,
  webDist: process.env.WEB_DIST ?? resolve(import.meta.dirname, "../../web/dist"),
  migrationsDir: resolve(import.meta.dirname, "../drizzle"),
  logLevel: process.env.LOG_LEVEL ?? (isProd ? "info" : "debug"),
} as const;
