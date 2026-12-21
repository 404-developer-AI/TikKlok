import { defineMessages, type CalendarOptionDto, type EmployeeCalendarDto } from "@tikklok/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Alert, Field, Icon, Loading } from "../components/ui";
import { useT } from "../i18n";
import { common } from "../i18n/common";
import { api, errorMessage } from "../lib/api";

const messages = defineMessages({
  en: {
    title: "Calendar",
    intro: "Leave requests and public holidays of this employee are written to the Microsoft 365 calendar you pick here. A request shows as \"Reserved: leave requested\" and becomes \"Leave / counter\" once approved; refused, withdrawn or cancelled leave is removed. Public holidays on working days are added from the home page.",
    mailbox: "Mailbox",
    linked: "Linked calendar",
    none: "No calendar linked",
    fetch: "Fetch calendars",
    fetchAgain: "Fetch again",
    pick: "Calendar",
    pickHint: "Only calendars TikKlok may write to. The default calendar is first.",
    default: "{name} (default)",
    noOptions: "This mailbox has no calendar TikKlok may write to.",
    unlink: "Stop syncing",
    unlinkHint: "Events already in the calendar stay; nothing new is added.",
    saved: "Saved. Requests still to come are added to {name}.",
    unlinked: "Syncing stopped.",
    synced: "{n} events in the calendar.",
    failed: "{n} not written yet: {message} TikKlok tries again every 10 minutes.",
    permissionNote: "Needs the Microsoft Graph application permission Calendars.ReadWrite with admin consent.",
  },
  nl: {
    title: "Agenda",
    intro: "Verlofaanvragen en feestdagen van deze werknemer worden in de Microsoft 365-agenda gezet die je hier kiest. Een aanvraag staat er als \"Gereserveerd: Verlof in aanvraag\" en wordt \"Verlof / teller\" na goedkeuring; geweigerd, ingetrokken of geannuleerd verlof wordt verwijderd. Feestdagen op werkdagen voeg je toe vanaf de startpagina.",
    mailbox: "Mailbox",
    linked: "Gekoppelde agenda",
    none: "Geen agenda gekoppeld",
    fetch: "Agenda's ophalen",
    fetchAgain: "Opnieuw ophalen",
    pick: "Agenda",
    pickHint: "Alleen agenda's waarin TikKlok mag schrijven. De standaardagenda staat eerst.",
    default: "{name} (standaard)",
    noOptions: "Deze mailbox heeft geen agenda waarin TikKlok mag schrijven.",
    unlink: "Niet meer syncen",
    unlinkHint: "Afspraken die al in de agenda staan, blijven; er komt niets nieuws bij.",
    saved: "Opgeslagen. Aanvragen die nog komen, worden in {name} gezet.",
    unlinked: "Syncen gestopt.",
    synced: "{n} afspraken in de agenda.",
    failed: "{n} nog niet geschreven: {message} TikKlok probeert het elke 10 minuten opnieuw.",
    permissionNote: "Vraagt de Microsoft Graph-toepassingsmachtiging Calendars.ReadWrite met beheerderstoestemming.",
  },
});

export function CalendarSection({ employeeId }: { employeeId: string }) {
  const t = useT(messages);
  const c = useT(common);
  const queryClient = useQueryClient();
  const q = useQuery({ queryKey: ["employee-calendar", employeeId], queryFn: () => api.get<EmployeeCalendarDto>(`/api/employees/${employeeId}/calendar`) });
  const [options, setOptions] = useState<CalendarOptionDto[] | null>(null);
  const [choice, setChoice] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <Alert kind="error">{errorMessage(q.error)}</Alert>;
  const d = q.data;

  async function fetchOptions() {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const list = await api.get<CalendarOptionDto[]>(`/api/employees/${employeeId}/calendar/options`);
      setOptions(list);
      setChoice(list.find((o) => o.id === d.calendarId)?.id ?? list[0]?.id ?? "");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function save(calendarId: string | null) {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const res = await api.put<{ calendarName: string }>(`/api/employees/${employeeId}/calendar`, { calendarId });
      setInfo(calendarId ? t("saved", { name: res.calendarName }) : t("unlinked"));
      setOptions(null);
      await queryClient.invalidateQueries({ queryKey: ["employee-calendar", employeeId] });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h4>{t("title")}</h4>
      <p className="muted">{t("intro")}</p>
      {error && <Alert kind="error">{error}</Alert>}
      {info && <Alert kind="ok">{info}</Alert>}
      <dl className="facts">
        <dt>{t("mailbox")}</dt>
        <dd>{d.mailbox ?? "—"}</dd>
        <dt>{t("linked")}</dt>
        <dd>{d.calendarId ? d.calendarName : <span className="muted">{t("none")}</span>}</dd>
      </dl>
      {d.calendarId && (
        <p className="caption" style={{ marginTop: 8 }}>
          {t("synced", { n: d.synced })}
        </p>
      )}
      {d.failed.map((f) => (
        <Alert key={f.message} kind="warning">
          {t("failed", { n: f.count, message: f.message })}
        </Alert>
      ))}

      {options === null ? (
        <div className="row" style={{ gap: 8, marginTop: 12 }}>
          <button className="btn btn-secondary" onClick={fetchOptions} disabled={busy}>
            <Icon name="calendar_month" />
            {t("fetch")}
          </button>
          {d.calendarId && (
            <button className="btn btn-ghost" onClick={() => save(null)} disabled={busy} title={t("unlinkHint")}>
              {t("unlink")}
            </button>
          )}
        </div>
      ) : options.length === 0 ? (
        <Alert kind="info">{t("noOptions")}</Alert>
      ) : (
        <div style={{ marginTop: 12, maxWidth: 480 }}>
          <Field label={t("pick")} htmlFor="cal-pick" hint={t("pickHint")}>
            <select id="cal-pick" className="input" value={choice} onChange={(e) => setChoice(e.target.value)}>
              {options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.isDefault ? t("default", { name: o.name }) : o.name}
                </option>
              ))}
            </select>
          </Field>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn btn-primary" onClick={() => save(choice)} disabled={busy || !choice}>
              {busy ? c("saving") : c("save")}
            </button>
            <button className="btn btn-secondary" onClick={fetchOptions} disabled={busy}>
              {t("fetchAgain")}
            </button>
            <button className="btn btn-ghost" onClick={() => setOptions(null)} disabled={busy}>
              {c("cancel")}
            </button>
          </div>
        </div>
      )}
      <p className="caption" style={{ marginTop: 16 }}>
        {t("permissionNote")}
      </p>
    </>
  );
}
