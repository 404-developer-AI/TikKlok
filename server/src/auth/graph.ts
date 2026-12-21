/**
 * Microsoft Graph (app-only) for reading users from Entra ID.
 *
 * Uses the same app registration as sign-in. It needs the **application**
 * permission `User.Read.All` with admin consent (see docs/DEPLOYMENT.md).
 */
import * as oidc from "openid-client";
import { decrypt } from "../lib/crypto.js";
import { HttpError } from "../lib/errors.js";
import { getSetting } from "../lib/settings.js";
import { discover } from "./entra.js";

const GRAPH = "https://graph.microsoft.com/v1.0";
const SELECT = "id,displayName,givenName,surname,mail,userPrincipalName,jobTitle,department,mobilePhone,accountEnabled,userType";

export interface GraphUser {
  id: string;
  displayName: string | null;
  givenName: string | null;
  surname: string | null;
  mail: string | null;
  userPrincipalName: string;
  jobTitle: string | null;
  department: string | null;
  mobilePhone: string | null;
  accountEnabled: boolean | null;
  userType: string | null;
}

let token: { value: string; expiresAt: number; fingerprint: string } | null = null;

async function credentials() {
  const auth = await getSetting("auth");
  const e = auth.entra;
  if (!e.tenantId || !e.clientId || !e.clientSecretEnc) {
    throw new HttpError(409, "entra_not_configured", "Connect Microsoft Entra ID under Settings first.");
  }
  return { tenantId: e.tenantId, clientId: e.clientId, secret: decrypt(e.clientSecretEnc) };
}

async function accessToken(): Promise<string> {
  const c = await credentials();
  const fingerprint = `${c.tenantId}|${c.clientId}|${c.secret.length}`;
  if (token && token.fingerprint === fingerprint && token.expiresAt > Date.now() + 60_000) return token.value;
  const config = await discover(c.tenantId, c.clientId, c.secret);
  const res = await oidc.clientCredentialsGrant(config, { scope: "https://graph.microsoft.com/.default" });
  token = { value: res.access_token, expiresAt: Date.now() + (res.expires_in ?? 3600) * 1000, fingerprint };
  return token.value;
}

async function graphGet<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${await accessToken()}` } });
  if (res.status === 403 || res.status === 401) {
    throw new HttpError(
      502,
      "graph_forbidden",
      "Microsoft Graph refused the request. Give the app registration the application permission User.Read.All and grant admin consent.",
    );
  }
  if (res.status === 404) throw new HttpError(404, "graph_not_found", "This user no longer exists in Entra ID.");
  if (!res.ok) throw new HttpError(502, "graph_error", `Microsoft Graph answered ${res.status}. Try again later.`);
  return (await res.json()) as T;
}

/** Enabled member accounts of the tenant (no guests), sorted by name. */
export async function listUsers(): Promise<GraphUser[]> {
  const all: GraphUser[] = [];
  let url: string | undefined = `${GRAPH}/users?$select=${SELECT}&$top=999`;
  // Safety limit: 20 pages × 999 users.
  for (let page = 0; url && page < 20; page++) {
    const data: { value: GraphUser[]; "@odata.nextLink"?: string } = await graphGet(url);
    all.push(...data.value);
    url = data["@odata.nextLink"];
  }
  return all
    .filter((u) => u.accountEnabled !== false && (u.userType ?? "Member") === "Member")
    .sort((a, b) => (a.displayName ?? "").localeCompare(b.displayName ?? ""));
}

export async function getUser(id: string): Promise<GraphUser> {
  return graphGet<GraphUser>(`${GRAPH}/users/${encodeURIComponent(id)}?$select=${SELECT}`);
}

export function emailOf(u: GraphUser): string {
  return (u.mail || u.userPrincipalName).toLowerCase();
}

export async function tenantId(): Promise<string> {
  return (await credentials()).tenantId;
}
