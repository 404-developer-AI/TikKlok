import { defineMessages, type LeaveMailSettings, type LeaveMailSettingsDto } from "@tikklok/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { common } from "../i18n/common";
import { useT } from "../i18n";
import { api, errorMessage } from "../lib/api";
import { Alert, Field } from "./ui";

const messages = defineMessages({
  en: {
    title: "Leave e-mails",
    subtitle: "A new request or cancellation is mailed to the recipients below; the decision is mailed to the employee.",
    recipientsLabel: "New requests and cancellations go to",
    recipientsAll: "Everyone who may approve leave",
    recipientsAllDesc: "Now: {names}.",
    recipientsSelected: "Only the people I tick",
    recipientsSelectedDesc: "Only people who may approve leave can be ticked. Someone who loses that permission no longer gets mails.",
    noApprovers: "Nobody may approve leave yet. Give someone the permission Approve leave under Roles.",
    nobody: "nobody",
    setupBefore: "Sent with Microsoft Graph from the mailbox below. Give the app registration the",
    application: "application",
    setupMiddle: "permission",
    setupAfter: "with admin consent. Without it the mails are not sent; requests keep working.",
    mailbox: "Sending mailbox",
    mailboxHint: "An existing mailbox in your tenant, for example a shared mailbox like noreply@example.com.",
    enabled: "Send leave e-mails",
    save: "Save e-mail settings",
    saved: "E-mail settings saved.",
    test: "Send test mail to me",
  },
  nl: {
    title: "Verlofmails",
    subtitle: "Een nieuwe aanvraag of annulering gaat per mail naar de ontvangers hieronder; de beslissing gaat naar de werknemer.",
    recipientsLabel: "Nieuwe aanvragen en annuleringen gaan naar",
    recipientsAll: "Iedereen die verlof mag goedkeuren",
    recipientsAllDesc: "Nu: {names}.",
    recipientsSelected: "Alleen de personen die ik aanvink",
    recipientsSelectedDesc: "Alleen wie verlof mag goedkeuren, kan je aanvinken. Wie die permissie verliest, krijgt geen mails meer.",
    noApprovers: "Nog niemand mag verlof goedkeuren. Geef iemand de permissie Verlof goedkeuren onder Rollen.",
    nobody: "niemand",
    setupBefore: "Verstuurd met Microsoft Graph vanaf de mailbox hieronder. Geef de app-registratie de Microsoft Graph-permissie van het type",
    application: "application",
    setupMiddle: "",
    setupAfter: "met beheerderstoestemming. Zonder die permissie vertrekken er geen mails; aanvragen werken gewoon verder.",
    mailbox: "Verzendende mailbox",
    mailboxHint: "Een bestaande mailbox in je tenant, bijvoorbeeld een gedeelde mailbox zoals noreply@example.com.",
    enabled: "Verlofmails versturen",
    save: "Mailinstellingen opslaan",
    saved: "Mailinstellingen opgeslagen.",
    test: "Testmail naar mij sturen",
  },
});

/** Its own save: the rest of the settings page is one form for organization and sign-in. */
export function LeaveMailSettingsCard() {
  const t = useT(messages);
  const c = useT(common);
  const queryClient = useQueryClient();
  const q = useQuery({ queryKey: ["leave-mail-settings"], queryFn: () => api.get<LeaveMailSettingsDto>("/api/admin/settings/leave-mail") });
  const [form, setForm] = useState<LeaveMailSettings | null>(null);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (q.data) {
      const { approvers, ...settings } = q.data;
      // Keep only people who may still approve, so a stale id does not block saving.
      const ids = new Set(approvers.map((a) => a.id));
      setForm({ ...settings, recipientUserIds: settings.recipientUserIds.filter((id) => ids.has(id)) });
    }
  }, [q.data]);

  if (q.error) return <Alert kind="error">{errorMessage(q.error)}</Alert>;
  if (!form || !q.data) return null;
  const approvers = q.data.approvers;

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      await api.put("/api/admin/settings/leave-mail", form);
      setMessage({ kind: "ok", text: t("saved") });
      await queryClient.invalidateQueries({ queryKey: ["leave-mail-settings"] });
    } catch (err) {
      setMessage({ kind: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await api.post<{ ok: boolean; message: string }>("/api/admin/settings/leave-mail/test", { fromMailbox: form!.fromMailbox });
      setMessage({ kind: res.ok ? "ok" : "error", text: res.message });
    } catch (err) {
      setMessage({ kind: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h4>{t("title")}</h4>
          <div className="muted">{t("subtitle")}</div>
        </div>
        <span className={`chip ${q.data?.enabled ? "chip-ok" : "chip-muted"}`}>{q.data?.enabled ? c("active") : c("off")}</span>
      </div>
      <Alert kind="info">
        {t("setupBefore")} <b>{t("application")}</b> {t("setupMiddle")} <code>Mail.Send</code> {t("setupAfter")}
      </Alert>
      {message && <Alert kind={message.kind}>{message.text}</Alert>}
      <div className="grid-2">
        <Field label={t("mailbox")} htmlFor="leave-mailbox" hint={t("mailboxHint")}>
          <input
            id="leave-mailbox"
            className="input"
            type="email"
            autoComplete="off"
            value={form.fromMailbox}
            placeholder="noreply@example.com"
            onChange={(e) => setForm({ ...form, fromMailbox: e.target.value })}
          />
        </Field>
      </div>
      <fieldset className="mail-recipients">
        <legend>{t("recipientsLabel")}</legend>
        {approvers.length === 0 && <Alert kind="warning">{t("noApprovers")}</Alert>}
        <label className="check-row">
          <input type="radio" name="leave-recipients" checked={form.recipients === "approvers"} onChange={() => setForm({ ...form, recipients: "approvers" })} />
          <div>
            {t("recipientsAll")}
            <div className="desc">{t("recipientsAllDesc", { names: approvers.map((a) => a.displayName).join(", ") || t("nobody") })}</div>
          </div>
        </label>
        <label className="check-row">
          <input type="radio" name="leave-recipients" checked={form.recipients === "selected"} onChange={() => setForm({ ...form, recipients: "selected" })} />
          <div>
            {t("recipientsSelected")}
            <div className="desc">{t("recipientsSelectedDesc")}</div>
          </div>
        </label>
        {form.recipients === "selected" && (
          <div className="mail-recipient-list">
            {approvers.map((a) => (
              <label key={a.id} className="check-row">
                <input
                  type="checkbox"
                  className="checkbox"
                  checked={form.recipientUserIds.includes(a.id)}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      recipientUserIds: e.target.checked ? [...form.recipientUserIds, a.id] : form.recipientUserIds.filter((id) => id !== a.id),
                    })
                  }
                />
                <div>
                  {a.displayName}
                  <div className="desc">{a.email}</div>
                </div>
              </label>
            ))}
          </div>
        )}
      </fieldset>
      <label className="check-row">
        <input type="checkbox" className="checkbox" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} />
        <div>{t("enabled")}</div>
      </label>
      <div className="row" style={{ marginTop: 12 }}>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={save}>
          {busy ? c("saving") : t("save")}
        </button>
        <button type="button" className="btn btn-secondary" disabled={busy || !form.fromMailbox} onClick={test}>
          {t("test")}
        </button>
      </div>
    </div>
  );
}
