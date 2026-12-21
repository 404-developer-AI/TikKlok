/**
 * Sign-in with Microsoft Entra ID (OpenID Connect, authorization code + PKCE).
 * Tenant, client id and client secret come from the `settings` table
 * (secret stored encrypted), never from environment files.
 */
import * as oidc from "openid-client";
import { decrypt, sha256 } from "../lib/crypto.js";
import { getSetting, redirectUriFor, type AuthSettings } from "../lib/settings.js";

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isGuid(value: string): boolean {
  return GUID.test(value);
}

let cached: { fingerprint: string; config: oidc.Configuration } | null = null;

export function clearEntraCache(): void {
  cached = null;
}

export async function discover(tenantId: string, clientId: string, clientSecret: string): Promise<oidc.Configuration> {
  const fingerprint = sha256(`${tenantId}|${clientId}|${clientSecret}`);
  if (cached?.fingerprint === fingerprint) return cached.config;
  const issuer = new URL(`https://login.microsoftonline.com/${tenantId}/v2.0`);
  const config = await oidc.discovery(issuer, clientId, clientSecret);
  cached = { fingerprint, config };
  return config;
}

export interface EntraContext {
  config: oidc.Configuration;
  settings: AuthSettings["entra"];
  redirectUri: string;
}

/** Loads the Entra configuration, or null when Entra sign-in is off or incomplete. */
export async function loadEntra(): Promise<EntraContext | null> {
  const [auth, general] = await Promise.all([getSetting("auth"), getSetting("general")]);
  const e = auth.entra;
  if (!e.enabled || !e.tenantId || !e.clientId || !e.clientSecretEnc || !general.publicUrl) return null;
  const config = await discover(e.tenantId, e.clientId, decrypt(e.clientSecretEnc));
  return { config, settings: e, redirectUri: redirectUriFor(general.publicUrl) };
}

export interface EntraFlowState {
  state: string;
  nonce: string;
  verifier: string;
  returnTo: string;
}

export async function beginLogin(ctx: EntraContext): Promise<{ url: URL; flow: EntraFlowState }> {
  const verifier = oidc.randomPKCECodeVerifier();
  const flow: EntraFlowState = {
    state: oidc.randomState(),
    nonce: oidc.randomNonce(),
    verifier,
    returnTo: "/",
  };
  const url = oidc.buildAuthorizationUrl(ctx.config, {
    redirect_uri: ctx.redirectUri,
    scope: "openid profile email",
    code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
    code_challenge_method: "S256",
    state: flow.state,
    nonce: flow.nonce,
    prompt: "select_account",
  });
  return { url, flow };
}

export interface EntraIdentity {
  tenantId: string;
  objectId: string;
  email: string;
  displayName: string;
}

export async function completeLogin(ctx: EntraContext, callbackUrl: URL, flow: EntraFlowState): Promise<EntraIdentity> {
  const tokens = await oidc.authorizationCodeGrant(ctx.config, callbackUrl, {
    pkceCodeVerifier: flow.verifier,
    expectedState: flow.state,
    expectedNonce: flow.nonce,
    idTokenExpected: true,
  });
  const claims = tokens.claims();
  if (!claims) throw new Error("No ID token in the response");
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const identity: EntraIdentity = {
    tenantId: str(claims.tid),
    objectId: str(claims.oid),
    email: (str(claims.email) || str(claims.preferred_username)).toLowerCase(),
    displayName: str(claims.name) || str(claims.preferred_username),
  };
  if (!identity.tenantId || !identity.objectId || !identity.email) {
    throw new Error("The ID token lacks tid, oid or an e-mail address");
  }
  return identity;
}

/**
 * Checks tenant, client id and secret against Microsoft by requesting an
 * app-only token. Needs no API permissions on the app registration.
 */
export async function testCredentials(tenantId: string, clientId: string, clientSecret: string): Promise<void> {
  clearEntraCache();
  const config = await discover(tenantId, clientId, clientSecret);
  await oidc.clientCredentialsGrant(config, { scope: "https://graph.microsoft.com/.default" });
}
