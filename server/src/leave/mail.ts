/**
 * Leave e-mails: a new request or cancellation goes to everyone who may
 * approve leave; a decision goes to the employee. Sent with Microsoft Graph
 * from the mailbox in Settings. Sending happens after the change is saved and
 * never makes it fail: a failure is logged and audited (without the mail text).
 */
import {
  COUNTER_LABELS_NL,
  COUNTER_TYPES,
  isUiLanguage,
  leaveAmount,
  localeOf,
  type LeaveDayAmount,
  type UiLanguage,
} from "@tikklok/shared";
import { sql } from "drizzle-orm";
import type { FastifyBaseLogger } from "fastify";
import { sendMail } from "../auth/graph.js";
import { db } from "../db/index.js";
import { audit } from "../lib/audit.js";
import { translate, type MessageKey, type MessageVars } from "../lib/messages.js";
import { getSetting } from "../lib/settings.js";
import { unitOf } from "./model.js";

export interface MailRequest {
  id: string;
  kind: string;
  counterType: string;
  fromDate: string;
  toDate: string;
  days: unknown;
  comment: string;
  halfPart?: string | null;
  startTime?: string | null;
  endTime?: string | null;
}

interface Recipient {
  id?: string;
  displayName?: string;
  email: string;
  language: UiLanguage;
}

function counterName(lang: UiLanguage, key: string): string {
  const c = COUNTER_TYPES.find((x) => x.key === key);
  if (!c) return key;
  return lang === "nl" ? COUNTER_LABELS_NL[c.key] : c.label;
}

function dateText(lang: UiLanguage, iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!)).toLocaleDateString(localeOf(lang), { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric" });
}

/** Counter, period and amount of a request in the recipient's language. */
function describe(lang: UiLanguage, r: MailRequest): MessageVars {
  const unit = unitOf(r.counterType);
  const amount = leaveAmount(r.days as LeaveDayAmount[], unit).toLocaleString(localeOf(lang));
  return {
    counter: counterName(lang, r.counterType),
    period:
      (r.fromDate === r.toDate ? dateText(lang, r.fromDate) : `${dateText(lang, r.fromDate)} – ${dateText(lang, r.toDate)}`) +
      (r.halfPart ? `, ${translate(lang, r.halfPart === "am" ? "mailMorning" : "mailAfternoon")}` : "") +
      (r.startTime && r.endTime ? `, ${r.startTime}–${r.endTime}` : ""),
    amount: translate(lang, unit === "days" ? "mailDays" : "mailHours", { n: amount }),
  };
}

/** Active users that may approve leave (directly or through a group), except `exceptUserId`. */
export async function approvers(exceptUserId: string | null): Promise<Required<Recipient>[]> {
  const result = await db.execute<{ id: string; display_name: string; email: string; ui_language: string }>(sql`
    SELECT u.id, u.display_name, u.email, u.ui_language FROM users u
    WHERE u.is_active AND u.id IS DISTINCT FROM ${exceptUserId} AND u.id IN (
      SELECT ur.user_id FROM user_roles ur JOIN role_permissions rp ON rp.role_id = ur.role_id
      WHERE rp.permission = 'leave.approve'
      UNION
      SELECT gm.user_id FROM group_members gm JOIN group_roles gr ON gr.group_id = gm.group_id
      JOIN role_permissions rp ON rp.role_id = gr.role_id
      WHERE rp.permission = 'leave.approve'
    )`);
  return result.rows
    .filter((r) => r.email)
    .map((r) => ({ id: r.id, displayName: r.display_name, email: r.email, language: isUiLanguage(r.ui_language) ? r.ui_language : "en" }))
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
}

async function deliver(
  log: FastifyBaseLogger,
  requestId: string,
  recipients: Recipient[],
  build: (lang: UiLanguage, link: string) => { subject: string; body: string },
): Promise<void> {
  const settings = await getSetting("leaveMail");
  if (!settings.enabled || !settings.fromMailbox || !recipients.length) return;
  const link = `${(await getSetting("general")).publicUrl.replace(/\/+$/, "")}/leave`;
  let failed = 0;
  for (const r of recipients) {
    const { subject, body } = build(r.language, link);
    try {
      await sendMail(settings.fromMailbox, r.email, subject, body);
    } catch (err) {
      failed++;
      log.error({ err, requestId }, "Leave mail could not be sent");
    }
  }
  if (failed) await audit(null, "leave.mail_failed", { type: "leave_request", id: requestId }, { failed, total: recipients.length });
}

/** Runs a notification in the background: the request that caused it does not wait or fail. */
function background(log: FastifyBaseLogger, run: () => Promise<void>): void {
  void run().catch((err) => log.error({ err }, "Leave mail failed"));
}

export function notifyNewRequest(log: FastifyBaseLogger, r: MailRequest, employeeName: string, employeeUserId: string): void {
  background(log, async () => {
    const settings = await getSetting("leaveMail");
    const all = await approvers(employeeUserId);
    // Only the chosen approvers, if the settings say so; they must still be allowed to approve.
    const recipients = settings.recipients === "selected" ? all.filter((a) => settings.recipientUserIds.includes(a.id)) : all;
    await deliver(log, r.id, recipients, (lang, link) => {
      const vars = { ...describe(lang, r), name: employeeName, link, comment: r.comment ? translate(lang, "mailComment", { text: r.comment }) : "" };
      const cancel = r.kind === "cancel";
      return {
        subject: translate(lang, cancel ? "mailCancelSubject" : "mailNewSubject", vars),
        body: translate(lang, cancel ? "mailCancelBody" : "mailNewBody", vars),
      };
    });
  });
}

export function notifyDecision(
  log: FastifyBaseLogger,
  r: MailRequest,
  employee: { email: string; language: string },
  approved: boolean,
  decidedByName: string,
  note: string,
): void {
  background(log, async () => {
    const language = isUiLanguage(employee.language) ? employee.language : "en";
    await deliver(log, r.id, [{ email: employee.email, language }], (lang, link) => {
      const decisionKey: MessageKey = approved ? "mailDecisionApproved" : "mailDecisionRefused";
      const vars = {
        ...describe(lang, r),
        decision: translate(lang, decisionKey),
        by: decidedByName,
        link,
        note: note ? translate(lang, "mailNote", { text: note }) : "",
      };
      const cancel = r.kind === "cancel";
      return {
        subject: translate(lang, cancel ? "mailCancelDecidedSubject" : "mailDecidedSubject", vars),
        body: translate(lang, cancel ? "mailCancelDecidedBody" : "mailDecidedBody", vars),
      };
    });
  });
}

/** Sends a test mail right away; errors go to the caller. */
export async function sendTestMail(fromMailbox: string, to: string, lang: UiLanguage): Promise<void> {
  await sendMail(fromMailbox, to, translate(lang, "mailTestSubject"), translate(lang, "mailTestBody"));
}
