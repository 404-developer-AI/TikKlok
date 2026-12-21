import { defineMessages, type HolidaySyncEmployeeDto, type HolidaySyncResultDto } from "@tikklok/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useT } from "../i18n";
import { api, errorMessage } from "../lib/api";
import { useFormat } from "../lib/format";
import { Alert, Icon } from "./ui";

const messages = defineMessages({
  en: {
    title: "Public holidays to add to calendars",
    intro: "Public holidays on a working day of employees with a linked calendar that are not in their calendar yet. Sync adds an all-day event with the name of the holiday; once added, it leaves this list.",
    calendar: "Calendar: {name}",
    sync: "Sync",
    syncEmployee: "Sync all ({n})",
    syncAll: "Sync everything ({n})",
    done: "{n} added to calendars.",
    failed: "{name}, {date}: {message}",
  },
  nl: {
    title: "Feestdagen om in agenda's te zetten",
    intro: "Feestdagen op een werkdag van werknemers met een gekoppelde agenda die nog niet in hun agenda staan. Sync zet er een afspraak voor de hele dag in met de naam van de feestdag; daarna verdwijnt ze uit deze lijst.",
    calendar: "Agenda: {name}",
    sync: "Sync",
    syncEmployee: "Alles syncen ({n})",
    syncAll: "Alles syncen voor iedereen ({n})",
    done: "{n} in de agenda's gezet.",
    failed: "{name}, {date}: {message}",
  },
});

type Item = { employeeId: string; date: string };

export function HolidaySyncCard() {
  const t = useT(messages);
  const f = useFormat();
  const queryClient = useQueryClient();
  const q = useQuery({ queryKey: ["calendar-holidays"], queryFn: () => api.get<HolidaySyncEmployeeDto[]>("/api/calendar/holidays") });
  const [busy, setBusy] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  if (q.error) return <Alert kind="error">{errorMessage(q.error)}</Alert>;
  const list = q.data ?? [];
  if (!list.length && !info && !errors.length) return null;
  const nameOf = (id: string) => list.find((e) => e.employeeId === id)?.displayName ?? "";
  const total = list.reduce((s, e) => s + e.holidays.length, 0);

  async function sync(key: string, items: Item[]) {
    setBusy(key);
    setInfo(null);
    setErrors([]);
    try {
      const res = await api.post<HolidaySyncResultDto>("/api/calendar/holidays/sync", { items });
      if (res.synced) setInfo(t("done", { n: res.synced }));
      setErrors(res.failed.map((x) => t("failed", { name: nameOf(x.employeeId), date: f.date(x.date), message: x.message })));
    } catch (err) {
      setErrors([errorMessage(err)]);
    } finally {
      setBusy(null);
      await queryClient.invalidateQueries({ queryKey: ["calendar-holidays"] });
    }
  }

  return (
    <div className="card">
      <div className="card-header">
        <h4 style={{ margin: 0 }}>{t("title")}</h4>
        {list.length > 1 && (
          <button
            className="btn btn-secondary"
            disabled={busy !== null}
            onClick={() => sync("all", list.flatMap((e) => e.holidays.map((h) => ({ employeeId: e.employeeId, date: h.date }))))}
          >
            <Icon name="sync" />
            {t("syncAll", { n: total })}
          </button>
        )}
      </div>
      <p className="muted">{t("intro")}</p>
      {info && <Alert kind="ok">{info}</Alert>}
      {errors.slice(0, 10).map((e) => (
        <Alert key={e} kind="warning">
          {e}
        </Alert>
      ))}
      {list.map((e) => (
        <div key={e.employeeId} className="holiday-sync">
          <div className="holiday-sync-head">
            <div style={{ minWidth: 0 }}>
              <b>{e.displayName}</b>
              <div className="caption">{t("calendar", { name: e.calendarName })}</div>
            </div>
            <button
              className="btn btn-secondary"
              disabled={busy !== null}
              onClick={() => sync(e.employeeId, e.holidays.map((h) => ({ employeeId: e.employeeId, date: h.date })))}
            >
              {t("syncEmployee", { n: e.holidays.length })}
            </button>
          </div>
          <ul className="holiday-sync-list">
            {e.holidays.map((h) => (
              <li key={h.date}>
                <span className="holiday-sync-date">{f.date(h.date)}</span>
                <span className="holiday-sync-name">{h.name}</span>
                <button
                  className="btn btn-ghost"
                  disabled={busy !== null}
                  onClick={() => sync(`${e.employeeId}|${h.date}`, [{ employeeId: e.employeeId, date: h.date }])}
                >
                  <Icon name="sync" />
                  {t("sync")}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
