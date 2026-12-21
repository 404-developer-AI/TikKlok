import { defineMessages, type PayrollFormat, type PayrollOverviewDto, type PayrollProblemDto } from "@tikklok/shared";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Alert, Icon, Loading, PageHeader } from "../components/ui";
import { useLocale, useT } from "../i18n";
import { ApiError, api, errorMessage } from "../lib/api";

const messages = defineMessages({
  en: {
    title: "Export",
    subtitle: "Approved hours of a month for payroll, as the payroll XML or as a PDF.",
    month: "Month",
    intro: "Tick the employees to export. An export is only made when the whole month is approved for every ticked employee and their numbers are filled in. Per planned working day it holds the leave per payroll code and the rest of the planned time as worked (0000); overtime and short time only go to the recuperation counter.",
    selectReady: "Tick all that are ready",
    selectNone: "Untick all",
    employee: "Employee",
    department: "Department",
    internal: "Internal no.",
    approved: "Approved",
    status: "Status",
    ready: "Ready",
    noDays: "No days this month",
    approvedOf: "{a} of {n} days",
    exportXml: "Export XML",
    exportPdf: "Export PDF",
    exporting: "Exporting…",
    selected: "{n} selected",
    done: "{file} downloaded.",
    general: "General",
    settingsLink: "Settings",
  },
  nl: {
    title: "Export",
    subtitle: "Goedgekeurde prestaties van een maand voor de loonverwerking, als loon-XML of als PDF.",
    month: "Maand",
    intro: "Vink de werknemers aan die in de export moeten. Een export wordt alleen gemaakt als de hele maand goedgekeurd is voor elke aangevinkte werknemer en hun nummers ingevuld zijn. Per geplande werkdag staat erin het verlof per looncode en de rest van de geplande tijd als gewerkt (0000); overuren en minuren gaan alleen naar de teller recuperatie.",
    selectReady: "Alle klare aanvinken",
    selectNone: "Alles uitvinken",
    employee: "Werknemer",
    department: "Afdeling",
    internal: "Intern nr.",
    approved: "Goedgekeurd",
    status: "Status",
    ready: "Klaar",
    noDays: "Geen dagen deze maand",
    approvedOf: "{a} van {n} dagen",
    exportXml: "XML exporteren",
    exportPdf: "PDF exporteren",
    exporting: "Exporteren…",
    selected: "{n} aangevinkt",
    done: "{file} gedownload.",
    general: "Algemeen",
    settingsLink: "Instellingen",
  },
});

/** The previous month, "YYYY-MM" (the usual month to export). */
function lastMonth(): string {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Brussels" });
  const [y, m] = today.split("-").map(Number);
  const d = new Date(Date.UTC(y!, m! - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function PayrollPage() {
  const t = useT(messages);
  const locale = useLocale();
  const [month, setMonth] = useState(lastMonth);
  const q = useQuery({
    queryKey: ["payroll", month],
    queryFn: () => api.get<PayrollOverviewDto>(`/api/payroll/overview?month=${month}`),
    enabled: /^\d{4}-\d{2}$/.test(month),
  });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<PayrollFormat | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; problems: PayrollProblemDto[] } | null>(null);

  // A new month starts with the employees that are ready ticked.
  useEffect(() => {
    if (q.data) setSelected(new Set(q.data.employees.filter((e) => e.days > 0 && !e.problems.length).map((e) => e.employeeId)));
    setError(null);
    setInfo(null);
  }, [q.data]);

  async function run(format: PayrollFormat) {
    setBusy(format);
    setError(null);
    setInfo(null);
    try {
      const file = await api.download("/api/payroll/export", { month, employeeIds: [...selected], format });
      setInfo(t("done", { file }));
    } catch (err) {
      const problems = err instanceof ApiError ? ((err.data?.problems as PayrollProblemDto[] | undefined) ?? []) : [];
      setError({ message: errorMessage(err), problems });
    } finally {
      setBusy(null);
    }
  }

  const monthLabel = (() => {
    const [y, m] = month.split("-").map(Number);
    return y && m ? new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(locale, { month: "long", year: "numeric", timeZone: "UTC" }) : month;
  })();
  const rows = q.data?.employees ?? [];
  const toggle = (id: string, on: boolean) =>
    setSelected((s) => {
      const n = new Set(s);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });

  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <div className="card">
        <div className="payroll-bar">
          <label className="payroll-month">
            <span className="caption">{t("month")}</span>
            <input className="input" type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
          </label>
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <button className="btn btn-primary" disabled={busy !== null || !selected.size || !q.data} onClick={() => run("xml")}>
              <Icon name="code" />
              {busy === "xml" ? t("exporting") : t("exportXml")}
            </button>
            <button className="btn btn-secondary" disabled={busy !== null || !selected.size || !q.data} onClick={() => run("pdf")}>
              <Icon name="picture_as_pdf" />
              {busy === "pdf" ? t("exporting") : t("exportPdf")}
            </button>
          </div>
        </div>
        <p className="muted">{t("intro")}</p>

        {info && <Alert kind="ok">{info}</Alert>}
        {error && (
          <Alert kind="error">
            {error.message}
            {error.problems.length > 0 && (
              <ul className="payroll-problems">
                {error.problems.map((p, i) => (
                  <li key={i}>
                    <b>{p.name || t("general")}</b>: {p.message}
                  </li>
                ))}
              </ul>
            )}
          </Alert>
        )}
        {q.data?.settingsProblem && (
          <Alert kind="warning">
            {q.data.settingsProblem} <Link to="/admin/settings">{t("settingsLink")}</Link>
          </Alert>
        )}

        {q.isLoading && <Loading />}
        {q.error && <Alert kind="error">{errorMessage(q.error)}</Alert>}
        {q.data && (
          <>
            <div className="row" style={{ gap: 8, margin: "8px 0" }}>
              <button
                className="btn btn-ghost"
                onClick={() => setSelected(new Set(rows.filter((e) => e.days > 0 && !e.problems.length).map((e) => e.employeeId)))}
              >
                {t("selectReady")}
              </button>
              <button className="btn btn-ghost" onClick={() => setSelected(new Set())}>
                {t("selectNone")}
              </button>
              <span className="caption" style={{ marginLeft: "auto" }}>
                {monthLabel} · {t("selected", { n: selected.size })}
              </span>
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th style={{ width: 32 }} />
                    <th>{t("employee")}</th>
                    <th className="hide-mobile">{t("department")}</th>
                    <th className="hide-mobile">{t("internal")}</th>
                    <th>{t("approved")}</th>
                    <th>{t("status")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((e) => (
                    <tr key={e.employeeId}>
                      <td>
                        <input
                          type="checkbox"
                          className="checkbox"
                          aria-label={e.displayName}
                          checked={selected.has(e.employeeId)}
                          onChange={(ev) => toggle(e.employeeId, ev.target.checked)}
                        />
                      </td>
                      <td>
                        <Link to={`/time/${e.employeeId}?month=${month}`}>{e.displayName}</Link>
                      </td>
                      <td className="hide-mobile">{e.department || "—"}</td>
                      <td className="hide-mobile">{e.internalNumber || "—"}</td>
                      <td>{e.days ? t("approvedOf", { a: e.approvedDays, n: e.days }) : <span className="muted">{t("noDays")}</span>}</td>
                      <td>
                        {e.problems.length === 0 ? (
                          <span className="chip chip-ok">{t("ready")}</span>
                        ) : (
                          e.problems.map((p) => (
                            <div key={p} className="caption payroll-problem">
                              {p}
                            </div>
                          ))
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </>
  );
}
