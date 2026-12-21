import { AccrualsCard } from "../components/AccrualsCard";
import {
  PLANNING_LIMITS as L,
  WEEKDAYS,
  blockMinutes,
  defineMessages,
  emptyWeek,
  formatMinutes,
  minutesOf,
  plannedBreakMinutes,
  weeklyMinutes,
  type EmployeePlanningDto,
  type Holiday,
  type HolidaySyncResult,
  type HolidayTemplateDto,
  type MeResponse,
  type ScheduleTemplateDto,
  type TimeClockSettings,
  type WeekPlan,
  type Weekday,
} from "@tikklok/shared";
import { ClockRulesCard } from "../components/ClockRulesCard";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, type FormEvent } from "react";
import { Alert, Dialog, Field, Icon, Loading, PageHeader } from "../components/ui";
import { useLocale, useT } from "../i18n";
import { common } from "../i18n/common";
import { api, errorMessage } from "../lib/api";
import { can } from "../lib/auth";
import { useFormat } from "../lib/format";

const messages = defineMessages({
  en: {
    title: "Planning",
    subtitle: "Work schedule and public holiday templates, linked to employees. The hours page compares what was worked with this planning.",
    tabSchedules: "Work schedules",
    tabHolidays: "Public holidays",
    tabEmployees: "Employees",
    tabClock: "Time clock",
    tabCounters: "Counters",
    autoTitle: "Automatic clock-out",
    autoText: "A clock that is still open at this time closes automatically. The day is marked Not clocked out in Hours and counts no hours until the employee or HR fills in the real end time. Someone who clocks in later than this time is closed at 23:59.",
    autoOn: "Close open clocks automatically",
    autoTime: "At",
    autoSaved: "Saved. Open clocks close at {time}.",
    autoSavedOff: "Saved. Open clocks stay open.",
    newSchedule: "New work schedule",
    noSchedules: "No work schedules yet. Make one, for example Monday to Friday 08:30–12:30 and 13:00–17:00.",
    perWeek: "{hours} per week",
    employeesLinked: "employees: {n}",
    editSchedule: "Work schedule",
    name: "Name",
    standardWeek: "Fill in Monday to Friday, 08:30–12:30 and 13:00–17:00",
    dayOff: "Day off",
    addBlock: "Add block",
    removeBlock: "Remove block",
    dayTotal: "{hours} worked, {break} break",
    weekTotal: "Total per week: {hours}",
    newHolidays: "New holiday template",
    noHolidays: "No holiday templates yet. Make one per year and fetch the Belgian public holidays.",
    holidaysCount: "{n} public holidays",
    editHolidays: "Public holidays",
    year: "Year",
    sync: "Fetch Belgian public holidays",
    syncing: "Fetching…",
    syncHint: "Replaces the list below with the Belgian public holidays of {year}. Check them, change what is needed, then save.",
    synced: "{n} public holidays fetched. Check them and save.",
    date: "Date",
    holidayName: "Public holiday",
    addHoliday: "Add a day",
    noHolidayRows: "No days yet. Fetch them or add them by hand.",
    weekendNote: "A public holiday on a day the employee does not work adds a day to the counter Paid public holiday.",
    deleteTitle: "Delete {name}?",
    deleteBody: "The template is removed. This cannot be undone.",
    employee: "Employee",
    department: "Department",
    schedule: "Work schedule",
    since: "since {date}",
    until: "until {date}",
    nextFrom: "from {date}: {name}",
    holidays: "Public holidays",
    none: "None",
    selected: "{n} selected",
    linkSchedule: "Link work schedule",
    linkHolidays: "Link public holidays",
    validFrom: "From",
    validFromHint: "The current schedule of each selected employee ends the day before. Later schedules are replaced.",
    holidayTemplate: "Holiday template",
    holidayLinkHint: "Replaces the template of the same year for each selected employee.",
    linked: "Linked. Employees: {n}.",
    history: "Planning of {name}",
    remove: "Remove",
    noEmployees: "No employees yet. Import them under Employees.",
    selectAll: "Select all",
  },
  nl: {
    title: "Planning",
    subtitle: "Templates voor werkroosters en feestdagen, gekoppeld aan werknemers. De prestatiepagina vergelijkt de gewerkte uren met deze planning.",
    tabSchedules: "Werkroosters",
    tabHolidays: "Feestdagen",
    tabEmployees: "Werknemers",
    tabClock: "Tikklok",
    tabCounters: "Tellers",
    autoTitle: "Automatisch uittikken",
    autoText: "Een klok die op dit uur nog open staat, sluit automatisch. De dag krijgt in Prestaties de markering Niet uitgetikt en telt geen uren tot de werknemer of HR de echte eindtijd invult. Wie later dan dit uur intikt, wordt om 23:59 uitgetikt.",
    autoOn: "Open klokken automatisch sluiten",
    autoTime: "Om",
    autoSaved: "Opgeslagen. Open klokken sluiten om {time}.",
    autoSavedOff: "Opgeslagen. Open klokken blijven open.",
    newSchedule: "Nieuw werkrooster",
    noSchedules: "Nog geen werkroosters. Maak er een, bijvoorbeeld maandag tot vrijdag 08:30–12:30 en 13:00–17:00.",
    perWeek: "{hours} per week",
    employeesLinked: "werknemers: {n}",
    editSchedule: "Werkrooster",
    name: "Naam",
    standardWeek: "Maandag tot vrijdag invullen, 08:30–12:30 en 13:00–17:00",
    dayOff: "Vrije dag",
    addBlock: "Blok toevoegen",
    removeBlock: "Blok verwijderen",
    dayTotal: "{hours} werken, {break} pauze",
    weekTotal: "Totaal per week: {hours}",
    newHolidays: "Nieuwe feestdagentemplate",
    noHolidays: "Nog geen feestdagentemplates. Maak er een per jaar en haal de Belgische feestdagen op.",
    holidaysCount: "{n} feestdagen",
    editHolidays: "Feestdagen",
    year: "Jaar",
    sync: "Belgische feestdagen ophalen",
    syncing: "Ophalen…",
    syncHint: "Vervangt de lijst hieronder door de Belgische feestdagen van {year}. Controleer ze, pas aan wat nodig is en sla op.",
    synced: "{n} feestdagen opgehaald. Controleer ze en sla op.",
    date: "Datum",
    holidayName: "Feestdag",
    addHoliday: "Dag toevoegen",
    noHolidayRows: "Nog geen dagen. Haal ze op of voeg ze zelf toe.",
    weekendNote: "Een feestdag op een dag dat de werknemer niet werkt, geeft een dag extra op de teller Betaalde feestdag.",
    deleteTitle: "{name} verwijderen?",
    deleteBody: "De template wordt verwijderd. Dit kan niet ongedaan gemaakt worden.",
    employee: "Werknemer",
    department: "Afdeling",
    schedule: "Werkrooster",
    since: "sinds {date}",
    until: "tot {date}",
    nextFrom: "vanaf {date}: {name}",
    holidays: "Feestdagen",
    none: "Geen",
    selected: "{n} geselecteerd",
    linkSchedule: "Werkrooster koppelen",
    linkHolidays: "Feestdagen koppelen",
    validFrom: "Vanaf",
    validFromHint: "Het huidige rooster van elke gekozen werknemer stopt de dag ervoor. Latere roosters worden vervangen.",
    holidayTemplate: "Feestdagentemplate",
    holidayLinkHint: "Vervangt bij elke gekozen werknemer de template van hetzelfde jaar.",
    linked: "Gekoppeld. Werknemers: {n}.",
    history: "Planning van {name}",
    remove: "Verwijderen",
    noEmployees: "Nog geen werknemers. Importeer ze onder Werknemers.",
    selectAll: "Alles selecteren",
  },
});

type Tab = "schedules" | "holidays" | "employees" | "clock" | "counters";
const TABS = { schedules: "tabSchedules", holidays: "tabHolidays", employees: "tabEmployees", clock: "tabClock", counters: "tabCounters" } as const;

/** Short weekday names in the user's language (1 Jan 2024 was a Monday). */
function useWeekdayNames(style: "short" | "long" = "short"): Record<Weekday, string> {
  const locale = useLocale();
  return useMemo(() => {
    const out = {} as Record<Weekday, string>;
    for (const d of WEEKDAYS) out[d] = new Date(Date.UTC(2024, 0, d)).toLocaleDateString(locale, { weekday: style, timeZone: "UTC" });
    return out;
  }, [locale, style]);
}

function todayIso(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Brussels" });
}

export function PlanningPage({ me }: { me: MeResponse }) {
  const t = useT(messages);
  const [tab, setTab] = useState<Tab>("schedules");
  const canManage = can(me, "planning.manage");
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <div className="tabs" role="tablist">
        {(Object.keys(TABS) as Tab[]).filter((k) => k !== "counters" || can(me, "employees.accruals")).map((k) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "active" : ""} onClick={() => setTab(k)}>
            {t(TABS[k])}
          </button>
        ))}
      </div>
      {tab === "schedules" && <Schedules canManage={canManage} />}
      {tab === "holidays" && <Holidays canManage={canManage} />}
      {tab === "employees" && <Employees canManage={canManage} />}
      {tab === "clock" && (
        <>
          <ClockSettings canManage={canManage} />
          <ClockRulesCard canManage={canManage} />
        </>
      )}
      {tab === "counters" && can(me, "employees.accruals") && <AccrualsCard />}
    </>
  );
}

// --- Time clock settings -----------------------------------------------------

function ClockSettings({ canManage }: { canManage: boolean }) {
  const t = useT(messages);
  const c = useT(common);
  const queryClient = useQueryClient();
  const q = useQuery({ queryKey: ["clock-settings"], queryFn: () => api.get<TimeClockSettings>("/api/planning/clock-settings") });
  const [draft, setDraft] = useState<TimeClockSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  if (q.isLoading) return <Loading />;
  const value = draft ?? q.data;
  if (!value) return q.error ? <Alert kind="error">{errorMessage(q.error)}</Alert> : null;

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const saved = await api.put<TimeClockSettings>("/api/planning/clock-settings", value);
      queryClient.setQueryData(["clock-settings"], saved);
      setDraft(null);
      setInfo(saved.autoClockOut ? t("autoSaved", { time: saved.autoClockOutTime }) : t("autoSavedOff"));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card" style={{ maxWidth: 560 }} onSubmit={save}>
      <h4>{t("autoTitle")}</h4>
      <p className="muted">{t("autoText")}</p>
      {error && <Alert kind="error">{error}</Alert>}
      {info && <Alert kind="ok">{info}</Alert>}
      <label className="row" style={{ gap: 8, marginBottom: 12 }}>
        <input
          type="checkbox"
          className="checkbox"
          checked={value.autoClockOut}
          disabled={!canManage}
          onChange={(e) => setDraft({ ...value, autoClockOut: e.target.checked })}
        />
        {t("autoOn")}
      </label>
      <Field label={t("autoTime")} htmlFor="auto-time">
        <input
          id="auto-time"
          className="input"
          type="time"
          style={{ maxWidth: 160 }}
          value={value.autoClockOutTime}
          disabled={!canManage || !value.autoClockOut}
          onChange={(e) => setDraft({ ...value, autoClockOutTime: e.target.value })}
          required
        />
      </Field>
      {canManage && (
        <button type="submit" className="btn btn-primary" disabled={busy || !draft}>
          {busy ? c("saving") : c("save")}
        </button>
      )}
    </form>
  );
}

// --- Work schedules ----------------------------------------------------------

function dayText(blocks: { start: string; end: string }[]): string {
  return blocks.map((b) => `${b.start}–${b.end}`).join(", ");
}

function Schedules({ canManage }: { canManage: boolean }) {
  const t = useT(messages);
  const c = useT(common);
  const names = useWeekdayNames();
  const q = useQuery({ queryKey: ["schedules"], queryFn: () => api.get<ScheduleTemplateDto[]>("/api/planning/schedules") });
  const [editing, setEditing] = useState<ScheduleTemplateDto | "new" | null>(null);
  const [deleting, setDeleting] = useState<ScheduleTemplateDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();

  if (q.isLoading) return <Loading />;
  return (
    <>
      {(q.error || error) && <Alert kind="error">{errorMessage(q.error ?? new Error(error!))}</Alert>}
      {canManage && (
        <div className="row" style={{ marginBottom: 12 }}>
          <button className="btn btn-primary" onClick={() => setEditing("new")}>
            <Icon name="add" />
            {t("newSchedule")}
          </button>
        </div>
      )}
      {q.data?.length === 0 && <p className="muted">{t("noSchedules")}</p>}
      <div className="plan-grid">
        {q.data?.map((s) => (
          <div key={s.id} className="card plan-card">
            <div className="card-header">
              <div>
                <h4>{s.name}</h4>
                <div className="muted">
                  {t("perWeek", { hours: formatMinutes(s.weeklyMinutes) })} · {t("employeesLinked", { n: s.employeeCount })}
                </div>
              </div>
              {canManage && (
                <div className="card-actions">
                  <button className="btn btn-ghost" onClick={() => setEditing(s)} aria-label={c("edit")} title={c("edit")}>
                    <Icon name="edit" />
                  </button>
                  <button className="btn btn-ghost" onClick={() => setDeleting(s)} aria-label={c("delete")} title={c("delete")}>
                    <Icon name="delete" />
                  </button>
                </div>
              )}
            </div>
            <dl className="week-list">
              {WEEKDAYS.map((d) => (
                <div key={d} className={s.week[d]?.length ? "" : "off"}>
                  <dt>{names[d]}</dt>
                  <dd>{s.week[d]?.length ? dayText(s.week[d]!) : t("dayOff")}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
      {editing && <ScheduleEditor template={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      {deleting && (
        <ConfirmDelete
          name={deleting.name}
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            try {
              await api.del(`/api/planning/schedules/${deleting.id}`);
              await queryClient.invalidateQueries({ queryKey: ["schedules"] });
            } catch (err) {
              setError(errorMessage(err));
            }
            setDeleting(null);
          }}
        />
      )}
    </>
  );
}

function standardWeek(): WeekPlan {
  const week = emptyWeek();
  for (const d of [1, 2, 3, 4, 5] as const) week[d] = [{ start: "08:30", end: "12:30" }, { start: "13:00", end: "17:00" }];
  return week;
}

function ScheduleEditor({ template, onClose }: { template: ScheduleTemplateDto | null; onClose: () => void }) {
  const t = useT(messages);
  const c = useT(common);
  const names = useWeekdayNames("long");
  const queryClient = useQueryClient();
  const [name, setName] = useState(template?.name ?? "");
  const [week, setWeek] = useState<WeekPlan>(template?.week ?? standardWeek());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function setBlocks(d: Weekday, blocks: { start: string; end: string }[]) {
    setWeek({ ...week, [d]: blocks });
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = { name, week };
      if (template) await api.put(`/api/planning/schedules/${template.id}`, body);
      else await api.post("/api/planning/schedules", body);
      await queryClient.invalidateQueries({ queryKey: ["schedules"] });
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const valid = (b: { start: string; end: string }) => /^\d{2}:\d{2}$/.test(b.start) && /^\d{2}:\d{2}$/.test(b.end) && minutesOf(b.end) > minutesOf(b.start);

  return (
    <Dialog
      title={t("editSchedule")}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            {c("cancel")}
          </button>
          <button type="submit" form="schedule-form" className="btn btn-primary" disabled={busy || !name.trim()}>
            {busy ? c("saving") : c("save")}
          </button>
        </>
      }
    >
      <form id="schedule-form" onSubmit={save}>
        {error && <Alert kind="error">{error}</Alert>}
        <Field label={t("name")} htmlFor="sch-name">
          <input id="sch-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={L.nameLength} required />
        </Field>
        <button type="button" className="btn btn-secondary" style={{ marginBottom: 12 }} onClick={() => setWeek(standardWeek())}>
          {t("standardWeek")}
        </button>
        <div className="week-editor">
          {WEEKDAYS.map((d) => {
            const blocks = week[d] ?? [];
            const ok = blocks.every(valid);
            return (
              <div key={d} className="week-day">
                <div className="week-day-name">{names[d]}</div>
                <div className="week-day-blocks">
                  {blocks.length === 0 && <span className="muted">{t("dayOff")}</span>}
                  {blocks.map((b, i) => (
                    <div key={i} className="block-row">
                      <input
                        className="input"
                        type="time"
                        value={b.start}
                        aria-label={`${names[d]} ${i + 1} start`}
                        onChange={(e) => setBlocks(d, blocks.map((x, j) => (j === i ? { ...x, start: e.target.value } : x)))}
                        required
                      />
                      <span>–</span>
                      <input
                        className="input"
                        type="time"
                        value={b.end}
                        aria-label={`${names[d]} ${i + 1} end`}
                        onChange={(e) => setBlocks(d, blocks.map((x, j) => (j === i ? { ...x, end: e.target.value } : x)))}
                        required
                      />
                      <button type="button" className="btn btn-ghost" title={t("removeBlock")} aria-label={t("removeBlock")} onClick={() => setBlocks(d, blocks.filter((_, j) => j !== i))}>
                        <Icon name="close" />
                      </button>
                    </div>
                  ))}
                  <div className="row" style={{ gap: 8 }}>
                    {blocks.length < L.blocksPerDay && (
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => {
                          const last = blocks[blocks.length - 1];
                          setBlocks(d, [...blocks, last ? { start: "13:00", end: "17:00" } : { start: "08:30", end: "12:30" }]);
                        }}
                      >
                        <Icon name="add" />
                        {t("addBlock")}
                      </button>
                    )}
                    {blocks.length > 0 && ok && (
                      <span className="caption">{t("dayTotal", { hours: formatMinutes(blockMinutes(blocks)), break: formatMinutes(plannedBreakMinutes(blocks)) })}</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <p className="muted" style={{ marginTop: 12 }}>
          {t("weekTotal", { hours: formatMinutes(weeklyMinutes(week)) })}
        </p>
      </form>
    </Dialog>
  );
}

function ConfirmDelete({ name, onClose, onConfirm }: { name: string; onClose: () => void; onConfirm: () => Promise<void> }) {
  const t = useT(messages);
  const c = useT(common);
  return (
    <Dialog
      title={t("deleteTitle", { name })}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose}>
            {c("keep")}
          </button>
          <button className="btn btn-danger" onClick={() => void onConfirm()}>
            {c("delete")}
          </button>
        </>
      }
    >
      <p>{t("deleteBody")}</p>
    </Dialog>
  );
}

// --- Public holidays ---------------------------------------------------------

function Holidays({ canManage }: { canManage: boolean }) {
  const t = useT(messages);
  const c = useT(common);
  const f = useFormat();
  const q = useQuery({ queryKey: ["holiday-templates"], queryFn: () => api.get<HolidayTemplateDto[]>("/api/planning/holidays") });
  const [editing, setEditing] = useState<HolidayTemplateDto | "new" | null>(null);
  const [deleting, setDeleting] = useState<HolidayTemplateDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();

  if (q.isLoading) return <Loading />;
  return (
    <>
      {(q.error || error) && <Alert kind="error">{errorMessage(q.error ?? new Error(error!))}</Alert>}
      <p className="muted">{t("weekendNote")}</p>
      {canManage && (
        <div className="row" style={{ marginBottom: 12 }}>
          <button className="btn btn-primary" onClick={() => setEditing("new")}>
            <Icon name="add" />
            {t("newHolidays")}
          </button>
        </div>
      )}
      {q.data?.length === 0 && <p className="muted">{t("noHolidays")}</p>}
      <div className="plan-grid">
        {q.data?.map((h) => (
          <div key={h.id} className="card plan-card">
            <div className="card-header">
              <div>
                <h4>{h.name}</h4>
                <div className="muted">
                  {h.year} · {t("holidaysCount", { n: h.holidays.length })} · {t("employeesLinked", { n: h.employeeCount })}
                </div>
              </div>
              {canManage && (
                <div className="card-actions">
                  <button className="btn btn-ghost" onClick={() => setEditing(h)} aria-label={c("edit")} title={c("edit")}>
                    <Icon name="edit" />
                  </button>
                  <button className="btn btn-ghost" onClick={() => setDeleting(h)} aria-label={c("delete")} title={c("delete")}>
                    <Icon name="delete" />
                  </button>
                </div>
              )}
            </div>
            <dl className="week-list">
              {h.holidays.map((d) => (
                <div key={d.date}>
                  <dt>{f.date(d.date)}</dt>
                  <dd>{d.name}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
      {editing && <HolidayEditor template={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      {deleting && (
        <ConfirmDelete
          name={deleting.name}
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            try {
              await api.del(`/api/planning/holidays/${deleting.id}`);
              await queryClient.invalidateQueries({ queryKey: ["holiday-templates"] });
            } catch (err) {
              setError(errorMessage(err));
            }
            setDeleting(null);
          }}
        />
      )}
    </>
  );
}

function HolidayEditor({ template, onClose }: { template: HolidayTemplateDto | null; onClose: () => void }) {
  const t = useT(messages);
  const c = useT(common);
  const queryClient = useQueryClient();
  const nextYear = new Date().getFullYear() + 1;
  const [year, setYear] = useState(template?.year ?? nextYear);
  const [name, setName] = useState(template?.name ?? `TPL_Feestdagen_${nextYear}`);
  const [rows, setRows] = useState<Holiday[]>(template?.holidays ?? []);
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function sync() {
    setSyncing(true);
    setError(null);
    setInfo(null);
    try {
      const res = await api.get<HolidaySyncResult>(`/api/planning/holidays/sync?year=${year}`);
      setRows(res.holidays);
      setInfo(t("synced", { n: res.holidays.length }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSyncing(false);
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = { name, year, holidays: rows };
      if (template) await api.put(`/api/planning/holidays/${template.id}`, body);
      else await api.post("/api/planning/holidays", body);
      await queryClient.invalidateQueries({ queryKey: ["holiday-templates"] });
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      title={t("editHolidays")}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            {c("cancel")}
          </button>
          <button type="submit" form="holiday-form" className="btn btn-primary" disabled={busy || !name.trim()}>
            {busy ? c("saving") : c("save")}
          </button>
        </>
      }
    >
      <form id="holiday-form" onSubmit={save}>
        {error && <Alert kind="error">{error}</Alert>}
        {info && <Alert kind="ok">{info}</Alert>}
        <div className="grid-2">
          <Field label={t("name")} htmlFor="hol-name">
            <input id="hol-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={L.nameLength} required />
          </Field>
          <Field label={t("year")} htmlFor="hol-year">
            <input
              id="hol-year"
              className="input"
              type="number"
              min={2000}
              max={2100}
              value={year}
              onChange={(e) => {
                const y = Number(e.target.value);
                if (!template && name === `TPL_Feestdagen_${year}`) setName(`TPL_Feestdagen_${y}`);
                setYear(y);
              }}
              required
            />
          </Field>
        </div>
        <div className="row" style={{ marginBottom: 6 }}>
          <button type="button" className="btn btn-secondary" onClick={sync} disabled={syncing || year < 2000 || year > 2100}>
            <Icon name="sync" />
            {syncing ? t("syncing") : t("sync")}
          </button>
        </div>
        <p className="caption" style={{ marginBottom: 12 }}>
          {t("syncHint", { year })}
        </p>
        {rows.length === 0 && <p className="muted">{t("noHolidayRows")}</p>}
        {rows.map((r, i) => (
          <div key={i} className="holiday-row">
            <input
              className="input"
              type="date"
              value={r.date}
              min={`${year}-01-01`}
              max={`${year}-12-31`}
              aria-label={t("date")}
              onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)))}
              required
            />
            <input
              className="input"
              value={r.name}
              aria-label={t("holidayName")}
              maxLength={L.holidayNameLength}
              onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
              required
            />
            <button type="button" className="btn btn-ghost" aria-label={t("remove")} title={t("remove")} onClick={() => setRows(rows.filter((_, j) => j !== i))}>
              <Icon name="close" />
            </button>
          </div>
        ))}
        {rows.length < L.holidaysPerTemplate && (
          <button type="button" className="btn btn-ghost" onClick={() => setRows([...rows, { date: `${year}-01-01`, name: "" }])}>
            <Icon name="add" />
            {t("addHoliday")}
          </button>
        )}
      </form>
    </Dialog>
  );
}

// --- Employees ---------------------------------------------------------------

function currentSchedule(e: EmployeePlanningDto, today: string) {
  return e.schedules.find((s) => s.validFrom <= today && (s.validTo === null || s.validTo >= today)) ?? null;
}

function Employees({ canManage }: { canManage: boolean }) {
  const t = useT(messages);
  const f = useFormat();
  const queryClient = useQueryClient();
  const people = useQuery({ queryKey: ["planning-employees"], queryFn: () => api.get<EmployeePlanningDto[]>("/api/planning/employees") });
  const schedules = useQuery({ queryKey: ["schedules"], queryFn: () => api.get<ScheduleTemplateDto[]>("/api/planning/schedules") });
  const holidays = useQuery({ queryKey: ["holiday-templates"], queryFn: () => api.get<HolidayTemplateDto[]>("/api/planning/holidays") });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [dialog, setDialog] = useState<"schedule" | "holidays" | null>(null);
  const [detail, setDetail] = useState<EmployeePlanningDto | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const today = todayIso();

  if (people.isLoading) return <Loading />;
  const list = people.data ?? [];
  const allSelected = list.length > 0 && list.every((p) => selected.has(p.employeeId));

  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["planning-employees"] }),
      queryClient.invalidateQueries({ queryKey: ["schedules"] }),
      queryClient.invalidateQueries({ queryKey: ["holiday-templates"] }),
      queryClient.invalidateQueries({ queryKey: ["timesheet"] }),
    ]);
  }

  return (
    <>
      {people.error && <Alert kind="error">{errorMessage(people.error)}</Alert>}
      {info && <Alert kind="ok">{info}</Alert>}
      {list.length === 0 && <p className="muted">{t("noEmployees")}</p>}
      {canManage && selected.size > 0 && (
        <div className="bulk-bar">
          <span>{t("selected", { n: selected.size })}</span>
          <button className="btn btn-primary" onClick={() => setDialog("schedule")}>
            {t("linkSchedule")}
          </button>
          <button className="btn btn-secondary" onClick={() => setDialog("holidays")}>
            {t("linkHolidays")}
          </button>
        </div>
      )}
      {list.length > 0 && (
        <div className="card" style={{ padding: 0 }}>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  {canManage && (
                    <th style={{ width: 36 }}>
                      <input
                        type="checkbox"
                        className="checkbox"
                        aria-label={t("selectAll")}
                        checked={allSelected}
                        onChange={() => setSelected(allSelected ? new Set() : new Set(list.map((p) => p.employeeId)))}
                      />
                    </th>
                  )}
                  <th>{t("employee")}</th>
                  <th className="hide-mobile">{t("department")}</th>
                  <th>{t("schedule")}</th>
                  <th className="hide-mobile">{t("holidays")}</th>
                </tr>
              </thead>
              <tbody>
                {list.map((p) => {
                  const cur = currentSchedule(p, today);
                  const next = p.schedules.filter((s) => s.validFrom > today).at(-1);
                  return (
                    <tr key={p.employeeId} className="clickable" onClick={() => setDetail(p)}>
                      {canManage && (
                        <td onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            className="checkbox"
                            aria-label={p.displayName}
                            checked={selected.has(p.employeeId)}
                            onChange={() => {
                              const s = new Set(selected);
                              if (s.has(p.employeeId)) s.delete(p.employeeId);
                              else s.add(p.employeeId);
                              setSelected(s);
                            }}
                          />
                        </td>
                      )}
                      <td>{p.displayName}</td>
                      <td className="hide-mobile">{p.department || "—"}</td>
                      <td>
                        {cur ? (
                          <>
                            {cur.templateName} <span className="caption">{t("since", { date: f.date(cur.validFrom) })}</span>
                          </>
                        ) : (
                          <span className="muted">{t("none")}</span>
                        )}
                        {next && <div className="caption">{t("nextFrom", { date: f.date(next.validFrom), name: next.templateName })}</div>}
                      </td>
                      <td className="hide-mobile">
                        {p.holidayTemplates.length ? (
                          <div className="chips">
                            {p.holidayTemplates.map((h) => (
                              <span key={h.year} className="chip" title={h.name}>
                                {h.year}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="muted">{t("none")}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {dialog && (
        <LinkDialog
          kind={dialog}
          employeeIds={[...selected]}
          schedules={schedules.data ?? []}
          holidays={holidays.data ?? []}
          onClose={() => setDialog(null)}
          onDone={async (n) => {
            setDialog(null);
            setSelected(new Set());
            setInfo(t("linked", { n }));
            await refresh();
          }}
        />
      )}
      {detail && (
        <EmployeePlanning
          person={list.find((p) => p.employeeId === detail.employeeId) ?? detail}
          canManage={canManage}
          onClose={() => setDetail(null)}
          onChanged={refresh}
        />
      )}
    </>
  );
}

function LinkDialog({
  kind,
  employeeIds,
  schedules,
  holidays,
  onClose,
  onDone,
}: {
  kind: "schedule" | "holidays";
  employeeIds: string[];
  schedules: ScheduleTemplateDto[];
  holidays: HolidayTemplateDto[];
  onClose: () => void;
  onDone: (n: number) => Promise<void>;
}) {
  const t = useT(messages);
  const c = useT(common);
  const options = kind === "schedule" ? schedules.map((s) => ({ id: s.id, label: s.name })) : holidays.map((h) => ({ id: h.id, label: `${h.name} (${h.year})` }));
  const [templateId, setTemplateId] = useState(options[0]?.id ?? "");
  const [validFrom, setValidFrom] = useState(todayIso());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const res =
        kind === "schedule"
          ? await api.post<{ count: number }>("/api/planning/employees/schedule", { employeeIds, templateId, validFrom })
          : await api.post<{ count: number }>("/api/planning/employees/holidays", { employeeIds, templateId });
      await onDone(res.count);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Dialog
      title={kind === "schedule" ? t("linkSchedule") : t("linkHolidays")}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose}>
            {c("cancel")}
          </button>
          <button className="btn btn-primary" disabled={busy || !templateId || (kind === "schedule" && !validFrom)} onClick={save}>
            {c("save")}
          </button>
        </>
      }
    >
      {error && <Alert kind="error">{error}</Alert>}
      <p className="muted">{t("selected", { n: employeeIds.length })}</p>
      <Field label={kind === "schedule" ? t("schedule") : t("holidayTemplate")} htmlFor="link-tpl">
        <select id="link-tpl" className="input" value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </Field>
      {kind === "schedule" ? (
        <Field label={t("validFrom")} htmlFor="link-from" hint={t("validFromHint")}>
          <input id="link-from" className="input" type="date" value={validFrom} onChange={(e) => setValidFrom(e.target.value)} required />
        </Field>
      ) : (
        <p className="caption">{t("holidayLinkHint")}</p>
      )}
    </Dialog>
  );
}

function EmployeePlanning({
  person,
  canManage,
  onClose,
  onChanged,
}: {
  person: EmployeePlanningDto;
  canManage: boolean;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const t = useT(messages);
  const c = useT(common);
  const f = useFormat();
  const [error, setError] = useState<string | null>(null);

  async function run(url: string) {
    setError(null);
    try {
      await api.del(url);
      await onChanged();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <Dialog
      title={t("history", { name: person.displayName })}
      onClose={onClose}
      footer={
        <button className="btn btn-secondary" onClick={onClose}>
          {c("close")}
        </button>
      }
    >
      {error && <Alert kind="error">{error}</Alert>}
      <h4>{t("schedule")}</h4>
      {person.schedules.length === 0 && <p className="muted">{t("none")}</p>}
      {person.schedules.map((s) => (
        <div key={s.id} className="history-row">
          <div>
            <div>{s.templateName}</div>
            <div className="caption">
              {t("since", { date: f.date(s.validFrom) })}
              {s.validTo ? ` · ${t("until", { date: f.date(s.validTo) })}` : ""}
            </div>
          </div>
          {canManage && (
            <button className="btn btn-ghost" onClick={() => run(`/api/planning/employees/${person.employeeId}/schedules/${s.id}`)}>
              {t("remove")}
            </button>
          )}
        </div>
      ))}
      <h4 style={{ marginTop: 16 }}>{t("holidays")}</h4>
      {person.holidayTemplates.length === 0 && <p className="muted">{t("none")}</p>}
      {person.holidayTemplates.map((h) => (
        <div key={h.year} className="history-row">
          <div>
            <div>{h.name}</div>
            <div className="caption">{h.year}</div>
          </div>
          {canManage && (
            <button className="btn btn-ghost" onClick={() => run(`/api/planning/employees/${person.employeeId}/holidays/${h.year}`)}>
              {t("remove")}
            </button>
          )}
        </div>
      ))}
    </Dialog>
  );
}
