import {
  TIME_LIMITS,
  defineMessages,
  formatMinutes,
  type DayIssue,
  type MeResponse,
  type TimeDayDto,
  type TimesheetDto,
  type TimesheetSummaryDto,
} from "@tikklok/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router";
import { DayLeaveSection, lineMinutes, linesOf, type LeaveLine } from "../components/DayLeaveSection";
import { useClock } from "../components/TimeClock";
import { useCatalog } from "../i18n/catalog";
import { Alert, Dialog, Field, Icon, Loading, PageHeader } from "../components/ui";
import { useLocale, useT } from "../i18n";
import { common } from "../i18n/common";
import { api, errorMessage } from "../lib/api";
import { can } from "../lib/auth";
import { useFormat } from "../lib/format";

const messages = defineMessages({
  en: {
    title: "Hours",
    overviewSubtitle: "Every employee for the month. Open an employee to check the days and approve them.",
    ownSubtitle: "Your hours of the month. Correct the calculated start or end when you clocked too early or too late; HR or your employer approves.",
    employee: "Employee",
    department: "Department",
    planned: "Planned",
    worked: "Worked",
    difference: "Difference",
    approvedDays: "Approved",
    attention: "To check",
    yourHours: "Your hours",
    noEmployees: "No employees yet.",
    previous: "Previous month",
    next: "Next month",
    back: "All employees",
    day: "Day",
    planning: "Planning",
    start: "Start",
    end: "End",
    sdLogin: "Servicedesk login",
    sdRegistration: "Servicedesk registration",
    clock: "Time clock",
    calculation: "Calculation",
    breakCol: "Break",
    status: "Status",
    servicedeskLater: "Comes from the servicedesk in a later version.",
    approved: "Approved",
    approvedBy: "Approved by {name}",
    open: "Open",
    edited: "corrected",
    byRule: "clock rule \"{name}\"",
    approveMonth: "Approve month",
    approveMonthHint: "Approves every past day without a point to check. Days with a point to check stay open.",
    approvedResult: "{n} days approved.",
    skippedResult: "{n} days with a point to check stay open.",
    dayTitle: "{date}",
    punches: "Clock times",
    noPunches: "No clock times.",
    in: "In",
    out: "Out",
    calcStart: "Calculation start",
    calcEnd: "Calculation end",
    calcHint: "Empty = the time clock after the clock rules.",
    breakMinutes: "Break (minutes)",
    breakRule: "Empty = the rule: the planned break on a full day, otherwise none.",
    note: "Note",
    approveDay: "Approve day",
    reopen: "Reopen",
    readOnlyApproved: "This day is approved. Ask HR to reopen it to change it.",
    future: "This day has not happened yet.",
    issue_missing_in: "Clock-in missing",
    issue_missing_out: "Clock-out missing",
    issue_no_punches: "No clock times",
    issue_unplanned: "Worked, not planned",
    issue_auto_out: "Not clocked out",
    autoOutTitle: "The clock closed automatically at {time}. Fill in the real end time.",
    autoOutHelp: "Not clocked out: the clock closed automatically at {time}. Fill in the real end time under Calculation end; until then this day counts no hours.",
    auto: "auto",
    break_planned: "planned",
    break_employee: "by employee",
    break_manager: "by HR",
    break_punches: "clocked out",
    break_none: "",
    holiday: "Public holiday",
    totalPlanned: "Planned",
    totalWorked: "Worked",
    totalDiff: "Difference",
    totalApproved: "Days approved",
    totalIssues: "Days to check",
    leave: "Leave",
    totalLeave: "Leave",
    leaveInvalid: "Fill in the hours of every leave line (between 0.01 and 24).",
  },
  nl: {
    title: "Prestaties",
    overviewSubtitle: "Alle werknemers van de maand. Open een werknemer om de dagen na te kijken en goed te keuren.",
    ownSubtitle: "Je uren van de maand. Pas de berekende start of het einde aan als je te vroeg of te laat tikte; HR of je werkgever keurt goed.",
    employee: "Werknemer",
    department: "Afdeling",
    planned: "Gepland",
    worked: "Gewerkt",
    difference: "Verschil",
    approvedDays: "Goedgekeurd",
    attention: "Na te kijken",
    yourHours: "Je eigen uren",
    noEmployees: "Nog geen werknemers.",
    previous: "Vorige maand",
    next: "Volgende maand",
    back: "Alle werknemers",
    day: "Dag",
    planning: "Planning",
    start: "Start",
    end: "Einde",
    sdLogin: "Servicedesk login",
    sdRegistration: "Servicedesk registratie",
    clock: "Tikklok",
    calculation: "Berekening",
    breakCol: "Pauze",
    status: "Status",
    servicedeskLater: "Komt in een latere versie uit de servicedesk.",
    approved: "Goedgekeurd",
    approvedBy: "Goedgekeurd door {name}",
    open: "Open",
    edited: "aangepast",
    byRule: "tikregel \"{name}\"",
    approveMonth: "Maand goedkeuren",
    approveMonthHint: "Keurt elke voorbije dag zonder aandachtspunt goed. Dagen met een aandachtspunt blijven open.",
    approvedResult: "{n} dagen goedgekeurd.",
    skippedResult: "{n} dagen met een aandachtspunt blijven open.",
    dayTitle: "{date}",
    punches: "Kloktijden",
    noPunches: "Geen kloktijden.",
    in: "In",
    out: "Uit",
    calcStart: "Berekening start",
    calcEnd: "Berekening einde",
    calcHint: "Leeg = de tikklok na de tikregels.",
    breakMinutes: "Pauze (minuten)",
    breakRule: "Leeg = de regel: de geplande pauze op een volle dag, anders geen.",
    note: "Opmerking",
    approveDay: "Dag goedkeuren",
    reopen: "Heropenen",
    readOnlyApproved: "Deze dag is goedgekeurd. Vraag HR om hem te heropenen om iets te wijzigen.",
    future: "Deze dag is nog niet geweest.",
    issue_missing_in: "Intikken ontbreekt",
    issue_missing_out: "Uittikken ontbreekt",
    issue_no_punches: "Geen kloktijden",
    issue_unplanned: "Gewerkt, niet gepland",
    issue_auto_out: "Niet uitgetikt",
    autoOutTitle: "De klok sloot automatisch om {time}. Vul de echte eindtijd in.",
    autoOutHelp: "Niet uitgetikt: de klok sloot automatisch om {time}. Vul de echte eindtijd in bij Berekening einde; tot dan telt deze dag geen uren.",
    auto: "auto",
    break_planned: "gepland",
    break_employee: "door werknemer",
    break_manager: "door HR",
    break_punches: "uitgetikt",
    break_none: "",
    holiday: "Feestdag",
    totalPlanned: "Gepland",
    totalWorked: "Gewerkt",
    totalDiff: "Verschil",
    totalApproved: "Dagen goedgekeurd",
    totalIssues: "Dagen na te kijken",
    leave: "Verlof",
    totalLeave: "Verlof",
    leaveInvalid: "Vul de uren van elke verloflijn in (tussen 0,01 en 24).",
  },
});

function thisMonth(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Brussels" }).slice(0, 7);
}

function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y!, m! - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function useMonth(): [string, (m: string) => void] {
  const [params, setParams] = useSearchParams();
  const raw = params.get("month");
  const month = raw && /^\d{4}-\d{2}$/.test(raw) ? raw : thisMonth();
  return [month, (m) => setParams({ month: m }, { replace: true })];
}

function MonthPicker({ month, onChange }: { month: string; onChange: (m: string) => void }) {
  const t = useT(messages);
  const locale = useLocale();
  const [y, m] = month.split("-").map(Number);
  const label = new Date(Date.UTC(y!, m! - 1, 1)).toLocaleDateString(locale, { month: "long", year: "numeric", timeZone: "UTC" });
  return (
    <div className="month-picker">
      <button className="btn btn-ghost" onClick={() => onChange(shiftMonth(month, -1))} aria-label={t("previous")} title={t("previous")}>
        <Icon name="chevron_left" />
      </button>
      <span className="month-label">{label}</span>
      <button className="btn btn-ghost" onClick={() => onChange(shiftMonth(month, 1))} aria-label={t("next")} title={t("next")}>
        <Icon name="chevron_right" />
      </button>
    </div>
  );
}

/** True on a phone, where the servicedesk and clock columns are hidden. */
function useIsPhone(): boolean {
  const query = "(max-width: 767px)";
  const [phone, setPhone] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setPhone(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return phone;
}

function Diff({ minutes }: { minutes: number }) {
  if (minutes === 0) return <span className="muted">0:00</span>;
  return <span className={minutes > 0 ? "diff-plus" : "diff-minus"}>{minutes > 0 ? `+${formatMinutes(minutes)}` : formatMinutes(minutes)}</span>;
}

/** /time: the overview for HR and employers, or straight to your own hours. */
export function TimePage({ me }: { me: MeResponse }) {
  const clock = useClock();
  if (!can(me, "time.view")) {
    if (clock.isLoading) return <Loading />;
    if (clock.data?.employeeId) return <Navigate to={`/time/${clock.data.employeeId}`} replace />;
    return <Navigate to="/" replace />;
  }
  return <Overview ownId={clock.data?.employeeId ?? null} />;
}

function Overview({ ownId }: { ownId: string | null }) {
  const t = useT(messages);
  const [month, setMonth] = useMonth();
  const navigate = useNavigate();
  const q = useQuery({ queryKey: ["timesheet", "summary", month], queryFn: () => api.get<TimesheetSummaryDto[]>(`/api/time/summary?month=${month}`) });

  return (
    <>
      <PageHeader
        title={t("title")}
        subtitle={t("overviewSubtitle")}
        actions={
          ownId && (
            <Link className="btn btn-secondary" to={`/time/${ownId}?month=${month}`}>
              {t("yourHours")}
            </Link>
          )
        }
      />
      <MonthPicker month={month} onChange={setMonth} />
      {q.error && <Alert kind="error">{errorMessage(q.error)}</Alert>}
      {q.isLoading ? (
        <Loading />
      ) : q.data?.length === 0 ? (
        <p className="muted">{t("noEmployees")}</p>
      ) : (
        <div className="card" style={{ padding: 0 }}>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("employee")}</th>
                  <th className="hide-mobile">{t("department")}</th>
                  <th className="num hide-mobile">{t("planned")}</th>
                  <th className="num">{t("worked")}</th>
                  <th className="num hide-mobile">{t("leave")}</th>
                  <th className="num">{t("difference")}</th>
                  <th className="num">{t("approvedDays")}</th>
                  <th className="num">{t("attention")}</th>
                </tr>
              </thead>
              <tbody>
                {q.data?.map((s) => (
                  <tr key={s.employeeId} className="clickable" onClick={() => navigate(`/time/${s.employeeId}?month=${month}`)}>
                    <td>{s.displayName}</td>
                    <td className="hide-mobile">{s.department || "—"}</td>
                    <td className="num hide-mobile">{formatMinutes(s.plannedMinutes)}</td>
                    <td className="num">{formatMinutes(s.workedMinutes)}</td>
                    <td className="num hide-mobile">{s.leaveMinutes ? formatMinutes(s.leaveMinutes) : "—"}</td>
                    <td className="num">
                      <Diff minutes={s.diffMinutes} />
                    </td>
                    <td className="num">
                      {s.days > 0 ? (
                        <span className={`chip ${s.approvedDays === s.days ? "chip-ok" : "chip-muted"}`}>
                          {s.approvedDays}/{s.days}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="num">{s.issueDays > 0 ? <span className="chip chip-warning">{s.issueDays}</span> : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}

/** /time/:employeeId: the month of one employee, day by day. */
export function TimesheetPage({ me }: { me: MeResponse }) {
  const t = useT(messages);
  const f = useFormat();
  const locale = useLocale();
  const { employeeId } = useParams();
  const [month, setMonth] = useMonth();
  const queryClient = useQueryClient();
  const q = useQuery({
    queryKey: ["timesheet", employeeId, month],
    queryFn: () => api.get<TimesheetDto>(`/api/time/employees/${employeeId}/${month}`),
  });
  const [editing, setEditing] = useState<TimeDayDto | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Brussels" });
  const phone = useIsPhone();
  const cat = useCatalog();

  if (q.isLoading) return <Loading />;
  const sheet = q.data;

  async function approveMonth() {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const res = await api.post<{ approved: number; skipped: number }>(`/api/time/employees/${employeeId}/approve-month`, { month });
      setInfo([t("approvedResult", { n: res.approved }), res.skipped ? t("skippedResult", { n: res.skipped }) : ""].join(" ").trim());
      await queryClient.invalidateQueries({ queryKey: ["timesheet"] });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const dayLabel = (date: string) => {
    const [y, m, d] = date.split("-").map(Number);
    return new Date(Date.UTC(y!, m! - 1, d!)).toLocaleDateString(locale, { weekday: "short", day: "numeric", timeZone: "UTC" });
  };

  return (
    <>
      <PageHeader
        title={sheet ? sheet.displayName : t("title")}
        subtitle={can(me, "time.view") ? undefined : t("ownSubtitle")}
        actions={
          <>
            {can(me, "time.view") && (
              <Link className="btn btn-secondary" to={`/time?month=${month}`}>
                <Icon name="arrow_back" />
                {t("back")}
              </Link>
            )}
            {sheet?.canApprove && (
              <button className="btn btn-primary" onClick={approveMonth} disabled={busy} title={t("approveMonthHint")}>
                <Icon name="done_all" />
                {t("approveMonth")}
              </button>
            )}
          </>
        }
      />
      <MonthPicker month={month} onChange={setMonth} />
      {(q.error || error) && <Alert kind="error">{error ?? errorMessage(q.error)}</Alert>}
      {info && <Alert kind="ok">{info}</Alert>}
      {sheet && (
        <>
          <div className="stats">
            <div className="stat">
              <div className="stat-label">{t("totalPlanned")}</div>
              <div className="stat-value">{formatMinutes(sheet.totals.plannedMinutes)}</div>
            </div>
            <div className="stat">
              <div className="stat-label">{t("totalWorked")}</div>
              <div className="stat-value">{formatMinutes(sheet.totals.workedMinutes)}</div>
            </div>
            {sheet.totals.leaveMinutes > 0 && (
              <div className="stat">
                <div className="stat-label">{t("totalLeave")}</div>
                <div className="stat-value">{formatMinutes(sheet.totals.leaveMinutes)}</div>
              </div>
            )}
            <div className="stat">
              <div className="stat-label">{t("totalDiff")}</div>
              <div className="stat-value">
                <Diff minutes={sheet.totals.diffMinutes} />
              </div>
            </div>
            <div className="stat">
              <div className="stat-label">{t("totalApproved")}</div>
              <div className="stat-value">
                {sheet.totals.approvedDays}/{sheet.totals.days}
              </div>
            </div>
            <div className={`stat ${sheet.totals.issueDays ? "stat-warning" : ""}`}>
              <div className="stat-label">{t("totalIssues")}</div>
              <div className="stat-value">{sheet.totals.issueDays}</div>
            </div>
          </div>

          <div className="card" style={{ padding: 0 }}>
            <div className="table-wrap">
              <table className="table ts-table">
                <thead>
                  <tr className="ts-group">
                    <th rowSpan={2}>{t("day")}</th>
                    <th rowSpan={2} className="hide-mobile">
                      {t("planning")}
                    </th>
                    <th colSpan={phone ? 1 : 4} className="ts-start">
                      {t("start")}
                    </th>
                    <th colSpan={phone ? 1 : 3} className="ts-end">
                      {t("end")}
                    </th>
                    <th rowSpan={2} className="num">
                      {t("breakCol")}
                    </th>
                    <th rowSpan={2} className="num">
                      {t("worked")}
                    </th>
                    <th rowSpan={2} className="num">
                      {t("difference")}
                    </th>
                    <th rowSpan={2}>{t("status")}</th>
                  </tr>
                  <tr className="ts-sub">
                    <th className="ts-start hide-mobile" title={t("servicedeskLater")}>
                      {t("sdLogin")}
                    </th>
                    <th className="hide-mobile" title={t("servicedeskLater")}>
                      {t("sdRegistration")}
                    </th>
                    <th className="hide-mobile">{t("clock")}</th>
                    <th className="ts-calc">{t("calculation")}</th>
                    <th className="ts-end hide-mobile" title={t("servicedeskLater")}>
                      {t("sdRegistration")}
                    </th>
                    <th className="hide-mobile">{t("clock")}</th>
                    <th className="ts-calc">{t("calculation")}</th>
                  </tr>
                </thead>
                <tbody>
                  {sheet.days.map((d) => {
                    const off = d.planned.minutes === 0;
                    // Leave can be entered ahead (HR, employer); hours only on days that happened.
                    const clickable = ((sheet.canEdit || sheet.canApprove) && d.date <= today) || sheet.canEditLeave || d.leave.length > 0;
                    return (
                      <tr
                        key={d.date}
                        className={[off ? "ts-off" : "", d.date === today ? "ts-today" : "", d.issues.includes("auto_out") ? "ts-alert" : "", clickable ? "clickable" : ""].join(" ")}
                        onClick={() => clickable && setEditing(d)}
                      >
                        <td className="ts-day">{dayLabel(d.date)}</td>
                        <td className="hide-mobile ts-plan">
                          {d.holiday ? (
                            <span className="chip chip-info" title={d.holiday}>
                              {t("holiday")}
                            </span>
                          ) : d.planned.blocks.length ? (
                            d.planned.blocks.map((b) => `${b.start}–${b.end}`).join(" · ")
                          ) : (
                            ""
                          )}
                        </td>
                        <td className="ts-start hide-mobile muted">{d.servicedesk.loginStart ?? "—"}</td>
                        <td className="hide-mobile muted">{d.servicedesk.registrationStart ?? "—"}</td>
                        <td className="hide-mobile">{d.clockIn ?? "—"}</td>
                        <td
                          className={`ts-calc ${d.calcStart !== d.clockIn ? "is-edited" : ""}`}
                          title={d.startRule ? t("byRule", { name: d.startRule }) : d.calcStart !== d.clockIn ? t("edited") : undefined}
                        >
                          {d.calcStart ?? "—"}
                        </td>
                        <td className="ts-end hide-mobile muted">{d.servicedesk.registrationEnd ?? "—"}</td>
                        <td className="hide-mobile" title={d.autoOut ? t("autoOutTitle", { time: d.clockOut ?? "" }) : undefined}>
                          {d.clockOut ?? "—"}
                          {d.autoOut && <span className="chip chip-warning chip-inline">{t("auto")}</span>}
                        </td>
                        <td
                          className={`ts-calc ${d.calcEnd !== d.clockOut ? "is-edited" : ""}`}
                          title={d.endRule ? t("byRule", { name: d.endRule }) : d.calcEnd !== d.clockOut ? t("edited") : undefined}
                        >
                          {d.calcEnd ?? "—"}
                        </td>
                        <td className="num" title={d.breakSource !== "none" ? t(`break_${d.breakSource}`) : undefined}>
                          {d.breakMinutes ? formatMinutes(d.breakMinutes) : "—"}
                        </td>
                        <td className="num">{d.workedMinutes || d.calcStart ? <b>{formatMinutes(d.workedMinutes)}</b> : "—"}</td>
                        <td className="num">{off && !d.workedMinutes ? "" : d.date > today ? "" : <Diff minutes={d.diffMinutes} />}</td>
                        <td>
                          <div className="chips">
                            {d.leaveMinutes > 0 && (
                              <span className="chip chip-info" title={d.leave.map((l) => `${cat.counter(l.counterType, l.counterType)} ${formatMinutes(l.minutes)}`).join(", ")}>
                                {t("leave")} {formatMinutes(d.leaveMinutes)}
                              </span>
                            )}
                            {d.issues.map((i) => (
                              <span key={i} className="chip chip-warning">
                                {t(`issue_${i}` as `issue_${DayIssue}`)}
                              </span>
                            ))}
                            {d.approved && (
                              <span className="chip chip-ok" title={d.approvedBy ? t("approvedBy", { name: d.approvedBy }) : undefined}>
                                {t("approved")}
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          <p className="caption" style={{ marginTop: 8 }}>
            {t("servicedeskLater")}
          </p>
        </>
      )}
      {editing && sheet && (
        <DayDialog
          sheet={sheet}
          day={editing}
          title={f.date(editing.date)}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await queryClient.invalidateQueries({ queryKey: ["timesheet"] });
            await queryClient.invalidateQueries({ queryKey: ["leave"] });
          }}
        />
      )}
    </>
  );
}

function DayDialog({
  sheet,
  day,
  title,
  onClose,
  onSaved,
}: {
  sheet: TimesheetDto;
  day: TimeDayDto;
  title: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const t = useT(messages);
  const c = useT(common);
  const [calcStart, setCalcStart] = useState(day.calcEdited ? (day.calcStart ?? "") : (day.calcStart ?? ""));
  const [calcEnd, setCalcEnd] = useState(day.calcEnd ?? "");
  const stored = day.breakSource === "employee" || day.breakSource === "manager";
  const [breakText, setBreakText] = useState(stored ? String(day.breakMinutes) : "");
  const [note, setNote] = useState(day.note);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const f = useFormat();
  const [leaveLines, setLeaveLines] = useState<LeaveLine[]>(() => linesOf(day, (n) => f.number(n, 2)));
  const isFuture = day.date > new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Brussels" });
  const editable = sheet.canEdit && !day.approved && !isFuture;
  const leaveEditable = sheet.canEditLeave && !day.approved;
  const leaveChanged =
    JSON.stringify(leaveLines.map((l) => [l.counterType, lineMinutes(l.hours)])) !== JSON.stringify(day.leave.map((l) => [l.counterType, l.minutes]));

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  function save(e: FormEvent) {
    e.preventDefault();
    // A time equal to the clock is stored as "use the clock", so a later punch correction still applies.
    // Equal to what the clock rules give = no manual correction, so the rules keep applying.
    const start = calcStart && calcStart !== day.ruleStart ? calcStart : null;
    const end = calcEnd && calcEnd !== day.ruleEnd ? calcEnd : null;
    const entries = leaveLines.map((l) => ({ counterType: l.counterType, minutes: lineMinutes(l.hours) }));
    if (leaveEditable && leaveChanged && entries.some((x) => x.minutes === null)) {
      setError(t("leaveInvalid"));
      return;
    }
    void run(async () => {
      if (editable) {
        await api.put(`/api/time/employees/${sheet.employeeId}/days/${day.date}`, {
          calcStart: start,
          calcEnd: end,
          breakMinutes: breakText.trim() === "" ? null : Math.round(Number(breakText)),
          note,
        });
      }
      if (leaveEditable && leaveChanged) await api.put(`/api/leave/employees/${sheet.employeeId}/days/${day.date}`, { entries });
    });
  }

  return (
    <Dialog
      title={t("dayTitle", { date: title })}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            {c("close")}
          </button>
          {sheet.canApprove && day.approved && (
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => run(() => api.post(`/api/time/employees/${sheet.employeeId}/reopen`, { dates: [day.date] }))}>
              {t("reopen")}
            </button>
          )}
          {sheet.canApprove && !day.approved && (
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => run(() => api.post(`/api/time/employees/${sheet.employeeId}/approve`, { dates: [day.date] }))}>
              {t("approveDay")}
            </button>
          )}
          {(editable || leaveEditable) && (
            <button type="submit" form="day-form" className="btn btn-primary" disabled={busy}>
              {busy ? c("saving") : c("save")}
            </button>
          )}
        </>
      }
    >
      {error && <Alert kind="error">{error}</Alert>}
      {day.approved && <Alert kind="info">{t("readOnlyApproved")}</Alert>}
      {isFuture && <Alert kind="info">{t("future")}</Alert>}
      {day.issues.includes("auto_out") && <Alert kind="warning">{t("autoOutHelp", { time: day.clockOut ?? "" })}</Alert>}
      <h4>{t("punches")}</h4>
      {day.punches.length === 0 ? (
        <p className="muted">{t("noPunches")}</p>
      ) : (
        <div className="chips" style={{ marginBottom: 12 }}>
          {day.punches.map((p) => (
            <span key={p.id} className={`chip ${p.kind === "in" ? "chip-ok" : "chip-muted"}`}>
              {p.kind === "in" ? t("in") : t("out")} {p.time}
              {p.auto ? ` (${t("auto")})` : ""}
            </span>
          ))}
        </div>
      )}
      {day.issues.length > 0 && (
        <div className="chips" style={{ marginBottom: 12 }}>
          {day.issues.map((i) => (
            <span key={i} className="chip chip-warning">
              {t(`issue_${i}` as `issue_${DayIssue}`)}
            </span>
          ))}
        </div>
      )}
      <form id="day-form" onSubmit={save}>
        <div className="grid-2">
          <Field label={t("calcStart")} htmlFor="d-start" hint={t("calcHint")}>
            <input id="d-start" className="input" type="time" value={calcStart} disabled={!editable} onChange={(e) => setCalcStart(e.target.value)} />
          </Field>
          <Field label={t("calcEnd")} htmlFor="d-end" hint={t("calcHint")}>
            <input id="d-end" className="input" type="time" value={calcEnd} disabled={!editable} onChange={(e) => setCalcEnd(e.target.value)} />
          </Field>
        </div>
        <Field label={t("breakMinutes")} htmlFor="d-break" hint={t("breakRule")}>
          <input
            id="d-break"
            className="input"
            type="number"
            min={0}
            max={TIME_LIMITS.breakMinutesMax}
            value={breakText}
            placeholder={String(stored ? "" : day.breakMinutes)}
            disabled={!editable}
            onChange={(e) => setBreakText(e.target.value)}
          />
        </Field>
        <Field label={t("note")} htmlFor="d-note">
          <textarea id="d-note" className="input" rows={2} maxLength={TIME_LIMITS.noteLength} value={note} disabled={!editable} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <DayLeaveSection day={day} lines={leaveLines} editable={leaveEditable} onChange={setLeaveLines} />
      </form>
    </Dialog>
  );
}
