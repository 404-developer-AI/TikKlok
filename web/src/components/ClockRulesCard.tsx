import {
  CLOCK_RULE_LIMITS,
  WEEKDAYS,
  applyClockRules,
  defineMessages,
  weekdayOf,
  type ClockRule,
  type ClockRuleAction,
  type ClockRulesSettings,
  type EmployeePlanningDto,
  type Weekday,
} from "@tikklok/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, type FormEvent } from "react";
import { common } from "../i18n/common";
import { useLocale, useT } from "../i18n";
import { api, errorMessage } from "../lib/api";
import { Alert, Dialog, Field, Icon, Loading } from "./ui";

const messages = defineMessages({
  en: {
    title: "Clock rules",
    text: "Turn a clock time into the calculation start or end, for example: clocked in from 08:15 to 08:30 → 08:30. The first active rule that matches is used; without a match the clock time counts. The time clock line in Hours always shows the real clock time, a manual correction always wins, and approved days keep the times they were approved with.",
    none: "No rules yet: the clock times count as they are.",
    add: "Add rule",
    save: "Save rules",
    saved: "Clock rules saved. They apply to days that are not approved yet.",
    name: "Name",
    when: "When",
    result: "Result",
    who: "For",
    active: "Active",
    inactive: "Off",
    up: "Move up",
    down: "Move down",
    remove: "Remove",
    kindIn: "Clock-in",
    kindOut: "Clock-out",
    between: "{from}–{to}",
    everyDay: "every day",
    actionSet: "becomes {time}",
    actionExact: "clock time (stop here)",
    actionUp: "round up to {step} min",
    actionDown: "round down to {step} min",
    actionNearest: "round to nearest {step} min",
    scopeAll: "Everyone",
    scopeOnly: "Only {names}",
    scopeExcept: "Everyone except {names}",
    editTitle: "Clock rule",
    kind: "Applies to",
    from: "From",
    to: "To (included)",
    days: "Days",
    daysHint: "None ticked = every day.",
    action: "Calculation time",
    optSet: "Fixed time",
    optExact: "Keep the clock time",
    optUp: "Round up",
    optDown: "Round down",
    optNearest: "Round to nearest",
    setTime: "Time",
    step: "Step (minutes)",
    scope: "Employees",
    optAll: "Everyone",
    optOnly: "Only these employees",
    optExcept: "Everyone except these employees",
    ruleActive: "Rule is active",
    apply: "Apply",
    unsaved: "Changes are not saved yet.",
    tryTitle: "Try it",
    tryEmployee: "Employee",
    tryDate: "Date",
    tryTime: "Clock time",
    tryResult: "Calculation: {time}",
    tryRule: "rule \"{name}\"",
    tryNoRule: "no rule, clock time",
  },
  nl: {
    title: "Tikregels",
    text: "Maak van een tiktijd het berekende begin of einde, bijvoorbeeld: ingetikt van 08:15 tot 08:30 → 08:30. De eerste actieve regel die past, wordt gebruikt; past er geen, dan telt de tiktijd. De lijn Tikklok in Prestaties toont altijd de echte tiktijd, een manuele correctie wint altijd, en goedgekeurde dagen houden de tijden waarmee ze goedgekeurd zijn.",
    none: "Nog geen regels: de tiktijden tellen zoals ze zijn.",
    add: "Regel toevoegen",
    save: "Regels opslaan",
    saved: "Tikregels opgeslagen. Ze gelden voor dagen die nog niet goedgekeurd zijn.",
    name: "Naam",
    when: "Wanneer",
    result: "Resultaat",
    who: "Voor",
    active: "Actief",
    inactive: "Uit",
    up: "Omhoog",
    down: "Omlaag",
    remove: "Verwijderen",
    kindIn: "Intikken",
    kindOut: "Uittikken",
    between: "{from}–{to}",
    everyDay: "elke dag",
    actionSet: "wordt {time}",
    actionExact: "tiktijd (hier stoppen)",
    actionUp: "naar boven op {step} min",
    actionDown: "naar beneden op {step} min",
    actionNearest: "afronden op {step} min",
    scopeAll: "Iedereen",
    scopeOnly: "Alleen {names}",
    scopeExcept: "Iedereen behalve {names}",
    editTitle: "Tikregel",
    kind: "Geldt voor",
    from: "Van",
    to: "Tot (inbegrepen)",
    days: "Dagen",
    daysHint: "Niets aangevinkt = elke dag.",
    action: "Berekende tijd",
    optSet: "Vast uur",
    optExact: "Tiktijd behouden",
    optUp: "Naar boven afronden",
    optDown: "Naar beneden afronden",
    optNearest: "Afronden naar dichtstbij",
    setTime: "Uur",
    step: "Stap (minuten)",
    scope: "Werknemers",
    optAll: "Iedereen",
    optOnly: "Alleen deze werknemers",
    optExcept: "Iedereen behalve deze werknemers",
    ruleActive: "Regel is actief",
    apply: "Toepassen",
    unsaved: "Wijzigingen zijn nog niet opgeslagen.",
    tryTitle: "Uitproberen",
    tryEmployee: "Werknemer",
    tryDate: "Datum",
    tryTime: "Tiktijd",
    tryResult: "Berekening: {time}",
    tryRule: "regel \"{name}\"",
    tryNoRule: "geen regel, tiktijd",
  },
});

function newRule(): ClockRule {
  return {
    id: crypto.randomUUID(),
    name: "",
    active: true,
    kind: "in",
    from: "08:15",
    to: "08:30",
    weekdays: [],
    action: "set",
    setTime: "08:30",
    stepMinutes: 15,
    scope: "all",
    employeeIds: [],
  };
}

function useWeekdayNames(): Record<Weekday, string> {
  const locale = useLocale();
  return useMemo(() => {
    const out = {} as Record<Weekday, string>;
    for (const d of WEEKDAYS) out[d] = new Date(Date.UTC(2024, 0, d)).toLocaleDateString(locale, { weekday: "short", timeZone: "UTC" });
    return out;
  }, [locale]);
}

/** Planning → Time clock: the list of clock rules, saved as a whole. */
export function ClockRulesCard({ canManage }: { canManage: boolean }) {
  const t = useT(messages);
  const c = useT(common);
  const days = useWeekdayNames();
  const queryClient = useQueryClient();
  const q = useQuery({ queryKey: ["clock-rules"], queryFn: () => api.get<ClockRulesSettings>("/api/planning/clock-rules") });
  const people = useQuery({ queryKey: ["planning-employees"], queryFn: () => api.get<EmployeePlanningDto[]>("/api/planning/employees") });
  const [draft, setDraft] = useState<ClockRule[] | null>(null);
  const [editing, setEditing] = useState<ClockRule | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  if (q.isLoading) return <Loading />;
  if (!q.data) return q.error ? <Alert kind="error">{errorMessage(q.error)}</Alert> : null;
  const rules = draft ?? q.data.rules;
  const nameOf = (id: string) => people.data?.find((p) => p.employeeId === id)?.displayName ?? "?";

  function change(next: ClockRule[]) {
    setDraft(next);
    setInfo(null);
  }
  function move(i: number, by: number) {
    const next = [...rules];
    const [r] = next.splice(i, 1);
    next.splice(i + by, 0, r!);
    change(next);
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const saved = await api.put<ClockRulesSettings>("/api/planning/clock-rules", { rules });
      queryClient.setQueryData(["clock-rules"], saved);
      // Hours show the new calculation times.
      void queryClient.invalidateQueries({ queryKey: ["timesheet"] });
      setDraft(null);
      setInfo(t("saved"));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function describe(r: ClockRule): string {
    const step = String(r.stepMinutes ?? 15);
    switch (r.action) {
      case "set":
        return t("actionSet", { time: r.setTime ?? "" });
      case "exact":
        return t("actionExact");
      case "round_up":
        return t("actionUp", { step });
      case "round_down":
        return t("actionDown", { step });
      default:
        return t("actionNearest", { step });
    }
  }
  function whoText(r: ClockRule): string {
    const names = r.employeeIds.map(nameOf).join(", ");
    return r.scope === "all" ? t("scopeAll") : r.scope === "only" ? t("scopeOnly", { names }) : t("scopeExcept", { names });
  }

  return (
    <div className="card" style={{ marginTop: 16 }}>
      <h4>{t("title")}</h4>
      <p className="muted">{t("text")}</p>
      {error && <Alert kind="error">{error}</Alert>}
      {info && <Alert kind="ok">{info}</Alert>}
      {rules.length === 0 ? (
        <p className="muted">{t("none")}</p>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{t("name")}</th>
                <th>{t("when")}</th>
                <th>{t("result")}</th>
                <th className="hide-mobile">{t("who")}</th>
                {canManage && <th />}
              </tr>
            </thead>
            <tbody>
              {rules.map((r, i) => (
                <tr key={r.id} className={canManage ? "clickable" : ""} onClick={() => canManage && setEditing(r)}>
                  <td>
                    {r.name}
                    {!r.active && <span className="chip" style={{ marginLeft: 8 }}>{t("inactive")}</span>}
                  </td>
                  <td>
                    {r.kind === "in" ? t("kindIn") : t("kindOut")} {t("between", { from: r.from, to: r.to })}
                    <div className="muted">{r.weekdays.length ? r.weekdays.map((d) => days[d]).join(", ") : t("everyDay")}</div>
                  </td>
                  <td>{describe(r)}</td>
                  <td className="hide-mobile">{whoText(r)}</td>
                  {canManage && (
                    <td style={{ whiteSpace: "nowrap" }} onClick={(e) => e.stopPropagation()}>
                      <button type="button" className="btn btn-ghost" aria-label={t("up")} title={t("up")} disabled={i === 0} onClick={() => move(i, -1)}>
                        <Icon name="arrow_upward" />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        aria-label={t("down")}
                        title={t("down")}
                        disabled={i === rules.length - 1}
                        onClick={() => move(i, 1)}
                      >
                        <Icon name="arrow_downward" />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        aria-label={t("remove")}
                        title={t("remove")}
                        onClick={() => change(rules.filter((x) => x.id !== r.id))}
                      >
                        <Icon name="delete" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {canManage && (
        <div className="row" style={{ marginTop: 12 }}>
          <button type="button" className="btn btn-secondary" disabled={rules.length >= CLOCK_RULE_LIMITS.rules} onClick={() => setEditing(newRule())}>
            {t("add")}
          </button>
          <button type="button" className="btn btn-primary" disabled={busy || !draft} onClick={save}>
            {busy ? c("saving") : t("save")}
          </button>
          {draft && <span className="muted">{t("unsaved")}</span>}
        </div>
      )}
      <TryRules rules={rules} people={people.data ?? []} />
      {editing && (
        <RuleDialog
          rule={editing}
          people={people.data ?? []}
          onClose={() => setEditing(null)}
          onApply={(r) => {
            change(rules.some((x) => x.id === r.id) ? rules.map((x) => (x.id === r.id ? r : x)) : [...rules, r]);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

/** Check a clock time against the rules on screen (also unsaved ones). */
function TryRules({ rules, people }: { rules: ClockRule[]; people: EmployeePlanningDto[] }) {
  const t = useT(messages);
  const [employeeId, setEmployeeId] = useState("");
  const [kind, setKind] = useState<"in" | "out">("in");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [time, setTime] = useState("08:20");
  const who = employeeId || people[0]?.employeeId || "";
  const ok = Boolean(who && date && /^\d{2}:\d{2}$/.test(time));
  const r = ok ? applyClockRules(rules, kind, time, who, weekdayOf(date)) : null;

  return (
    <div style={{ marginTop: 20 }}>
      <h4>{t("tryTitle")}</h4>
      <div className="row" style={{ alignItems: "flex-end" }}>
        <Field label={t("tryEmployee")} htmlFor="cr-try-emp">
          <select id="cr-try-emp" className="input" value={who} onChange={(e) => setEmployeeId(e.target.value)}>
            {people.map((p) => (
              <option key={p.employeeId} value={p.employeeId}>
                {p.displayName}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("kind")} htmlFor="cr-try-kind">
          <select id="cr-try-kind" className="input" value={kind} onChange={(e) => setKind(e.target.value as "in" | "out")}>
            <option value="in">{t("kindIn")}</option>
            <option value="out">{t("kindOut")}</option>
          </select>
        </Field>
        <Field label={t("tryDate")} htmlFor="cr-try-date">
          <input id="cr-try-date" className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label={t("tryTime")} htmlFor="cr-try-time">
          <input id="cr-try-time" className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </Field>
      </div>
      {r && (
        <p>
          <strong>{t("tryResult", { time: r.time })}</strong>{" "}
          <span className="muted">({r.rule ? t("tryRule", { name: r.rule }) : t("tryNoRule")})</span>
        </p>
      )}
    </div>
  );
}

function RuleDialog({
  rule,
  people,
  onClose,
  onApply,
}: {
  rule: ClockRule;
  people: EmployeePlanningDto[];
  onClose: () => void;
  onApply: (r: ClockRule) => void;
}) {
  const t = useT(messages);
  const c = useT(common);
  const days = useWeekdayNames();
  const [r, setR] = useState<ClockRule>(rule);
  const set = (patch: Partial<ClockRule>) => setR((x) => ({ ...x, ...patch }));
  const rounding = r.action.startsWith("round");

  function submit(e: FormEvent) {
    e.preventDefault();
    onApply({ ...r, name: r.name.trim() });
  }

  return (
    <Dialog
      title={t("editTitle")}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            {c("cancel")}
          </button>
          <button type="submit" form="clock-rule-form" className="btn btn-primary">
            {t("apply")}
          </button>
        </>
      }
    >
      <form id="clock-rule-form" onSubmit={submit}>
        <Field label={t("name")} htmlFor="cr-name">
          <input
            id="cr-name"
            className="input"
            value={r.name}
            maxLength={CLOCK_RULE_LIMITS.nameLength}
            onChange={(e) => set({ name: e.target.value })}
            required
          />
        </Field>
        <Field label={t("kind")} htmlFor="cr-kind">
          <select id="cr-kind" className="input" value={r.kind} onChange={(e) => set({ kind: e.target.value as ClockRule["kind"] })}>
            <option value="in">{t("kindIn")}</option>
            <option value="out">{t("kindOut")}</option>
          </select>
        </Field>
        <div className="row">
          <Field label={t("from")} htmlFor="cr-from">
            <input id="cr-from" className="input" type="time" value={r.from} onChange={(e) => set({ from: e.target.value })} required />
          </Field>
          <Field label={t("to")} htmlFor="cr-to">
            <input id="cr-to" className="input" type="time" value={r.to} onChange={(e) => set({ to: e.target.value })} required />
          </Field>
        </div>
        <Field label={t("days")} hint={t("daysHint")}>
          <div className="row" style={{ gap: 10 }}>
            {WEEKDAYS.map((d) => (
              <label key={d} className="row" style={{ gap: 4 }}>
                <input
                  type="checkbox"
                  className="checkbox"
                  checked={r.weekdays.includes(d)}
                  onChange={(e) => set({ weekdays: e.target.checked ? [...r.weekdays, d].sort() : r.weekdays.filter((x) => x !== d) })}
                />
                {days[d]}
              </label>
            ))}
          </div>
        </Field>
        <Field label={t("action")} htmlFor="cr-action">
          <select id="cr-action" className="input" value={r.action} onChange={(e) => set({ action: e.target.value as ClockRuleAction })}>
            <option value="set">{t("optSet")}</option>
            <option value="exact">{t("optExact")}</option>
            <option value="round_up">{t("optUp")}</option>
            <option value="round_down">{t("optDown")}</option>
            <option value="round_nearest">{t("optNearest")}</option>
          </select>
        </Field>
        {r.action === "set" && (
          <Field label={t("setTime")} htmlFor="cr-set">
            <input id="cr-set" className="input" type="time" value={r.setTime ?? ""} onChange={(e) => set({ setTime: e.target.value || null })} required />
          </Field>
        )}
        {rounding && (
          <Field label={t("step")} htmlFor="cr-step">
            <input
              id="cr-step"
              className="input"
              type="number"
              min={CLOCK_RULE_LIMITS.stepMin}
              max={CLOCK_RULE_LIMITS.stepMax}
              value={r.stepMinutes ?? ""}
              onChange={(e) => set({ stepMinutes: e.target.value ? Number(e.target.value) : null })}
              required
            />
          </Field>
        )}
        <Field label={t("scope")} htmlFor="cr-scope">
          <select id="cr-scope" className="input" value={r.scope} onChange={(e) => set({ scope: e.target.value as ClockRule["scope"] })}>
            <option value="all">{t("optAll")}</option>
            <option value="only">{t("optOnly")}</option>
            <option value="except">{t("optExcept")}</option>
          </select>
        </Field>
        {r.scope !== "all" && (
          <div className="clock-rule-people">
            {people.map((p) => (
              <label key={p.employeeId} className="row" style={{ gap: 6 }}>
                <input
                  type="checkbox"
                  className="checkbox"
                  checked={r.employeeIds.includes(p.employeeId)}
                  onChange={(e) => set({ employeeIds: e.target.checked ? [...r.employeeIds, p.employeeId] : r.employeeIds.filter((x) => x !== p.employeeId) })}
                />
                {p.displayName}
              </label>
            ))}
          </div>
        )}
        <label className="row" style={{ gap: 8, marginTop: 12 }}>
          <input type="checkbox" className="checkbox" checked={r.active} onChange={(e) => set({ active: e.target.checked })} />
          {t("ruleActive")}
        </label>
      </form>
    </Dialog>
  );
}
