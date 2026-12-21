/**
 * Microsoft Graph (app-only) for reading users from Entra ID, sending the
 * leave e-mails and writing leave and public holidays to calendars.
 *
 * Uses the same app registration as sign-in. It needs the **application**
 * permissions `User.Read.All`, for leave e-mails `Mail.Send` and for
 * calendars `Calendars.ReadWrite`, with admin consent (see docs/DEPLOYMENT.md).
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
    throw new HttpError(409, "entra_not_configured", "entraNotConfigured");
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
    throw new HttpError(502, "graph_forbidden", "graphForbidden");
  }
  if (res.status === 404) throw new HttpError(404, "graph_not_found", "graphNotFound");
  if (!res.ok) throw new HttpError(502, "graph_error", "graphError", { status: res.status });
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

/**
 * Sends a plain-text mail from `from` (a mailbox in the tenant) to one address.
 * Plain text on purpose: names and comments typed by users never become HTML.
 */
export async function sendMail(from: string, to: string, subject: string, text: string): Promise<void> {
  const res = await fetch(`${GRAPH}/users/${encodeURIComponent(from)}/sendMail`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      message: {
        subject,
        body: { contentType: "Text", content: text },
        toRecipients: [{ emailAddress: { address: to } }],
      },
      saveToSentItems: false,
    }),
  });
  if (res.status === 401 || res.status === 403 || res.status === 404) throw new HttpError(502, "graph_forbidden", "mailForbidden");
  if (!res.ok) throw new HttpError(502, "graph_error", "mailFailed", { status: res.status });
}

// --- Calendars --------------------------------------------------------------

export interface GraphCalendar {
  id: string;
  name: string;
  isDefaultCalendar: boolean;
  canEdit: boolean;
}

/**
 * An event in Belgian time: from `start` to `end` on one day, or all day from
 * `from` to `to` when there are no times. No categories, so Outlook shows it
 * in its default color.
 */
export interface CalendarEvent {
  subject: string;
  /** First day, "YYYY-MM-DD". */
  from: string;
  /** Last day, "YYYY-MM-DD" (inclusive). */
  to: string;
  /** "HH:MM" on `from`; both or neither. */
  start?: string | null;
  end?: string | null;
  showAs: "tentative" | "oof";
}

function nextDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function eventBody(e: CalendarEvent) {
  const timed = Boolean(e.start && e.end);
  return {
    subject: e.subject,
    body: { contentType: "Text", content: "" },
    isAllDay: !timed,
    start: { dateTime: timed ? `${e.from}T${e.start}:00` : `${e.from}T00:00:00`, timeZone: "Europe/Brussels" },
    end: { dateTime: timed ? `${e.from}T${e.end}:00` : `${nextDay(e.to)}T00:00:00`, timeZone: "Europe/Brussels" },
    showAs: e.showAs,
    isReminderOn: false,
    categories: [],
  };
}

async function calendarCall(method: string, url: string, body?: unknown): Promise<Response> {
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${await accessToken()}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 || res.status === 403) throw new HttpError(502, "graph_forbidden", "calendarForbidden");
  return res;
}

/** The calendars of a mailbox (`user` is the Entra object id or e-mail address). */
export async function listCalendars(user: string): Promise<GraphCalendar[]> {
  const res = await calendarCall("GET", `${GRAPH}/users/${encodeURIComponent(user)}/calendars?$select=id,name,isDefaultCalendar,canEdit&$top=100`);
  if (res.status === 404) throw new HttpError(404, "graph_not_found", "calendarNoMailbox");
  if (!res.ok) throw new HttpError(502, "graph_error", "graphError", { status: res.status });
  const data = (await res.json()) as { value: GraphCalendar[] };
  return data.value;
}

/** Creates an event; returns its id. */
export async function createEvent(user: string, calendarId: string, e: CalendarEvent): Promise<string> {
  const res = await calendarCall(
    "POST",
    `${GRAPH}/users/${encodeURIComponent(user)}/calendars/${encodeURIComponent(calendarId)}/events`,
    eventBody(e),
  );
  if (res.status === 404) throw new HttpError(404, "graph_not_found", "calendarNotFound");
  if (!res.ok) throw new HttpError(502, "graph_error", "graphError", { status: res.status });
  return ((await res.json()) as { id: string }).id;
}

/** Changes an event; false when it no longer exists (deleted in Outlook). */
export async function updateEvent(user: string, eventId: string, e: CalendarEvent): Promise<boolean> {
  const res = await calendarCall("PATCH", `${GRAPH}/users/${encodeURIComponent(user)}/events/${encodeURIComponent(eventId)}`, eventBody(e));
  if (res.status === 404) return false;
  if (!res.ok) throw new HttpError(502, "graph_error", "graphError", { status: res.status });
  return true;
}

/** Deletes an event; an event that is already gone counts as deleted. */
export async function deleteEvent(user: string, eventId: string): Promise<void> {
  const res = await calendarCall("DELETE", `${GRAPH}/users/${encodeURIComponent(user)}/events/${encodeURIComponent(eventId)}`);
  if (res.status === 404 || res.status === 410) return;
  if (!res.ok) throw new HttpError(502, "graph_error", "graphError", { status: res.status });
}

export function emailOf(u: GraphUser): string {
  return (u.mail || u.userPrincipalName).toLowerCase();
}

export async function tenantId(): Promise<string> {
  return (await credentials()).tenantId;
}
