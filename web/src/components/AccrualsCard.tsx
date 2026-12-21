import {
  ACCRUAL_LIMITS as L,
  COUNTER_TYPES,
  addMonths,
  defineMessages,
  type AccrualOverviewDto,
  type AccrualRuleDto,
  type AccrualScope,
  type CounterTypeKey,
  type EmployeeListItem,
} from "@tikklok/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useLocale, useT } from "../i18n";
import { useCatalog } from "../i18n/catalog";
import { common } from "../i18n/common";
import { useLeaveAmount } from "../i18n/leave";
import { api, errorMessage } from "../lib/api";
import { useFormat } from "../lib/format";
import { Alert, Dialog, Field, Icon, Loading } from "./ui";

const messages = defineMessages({
  en: {
    title: "Automatic counter increases",
    intro: "A rule releases an amount on a counter of employees on a set day of every month, for example one ADV day of 8 hours on Paid compensatory rest on the 15th, at most 12 days a year. Only employees in service on that day get it. What is still to come this year shows as locked on the employee's counters and cannot be taken yet. Every release is kept per month: you can undo a month below.",
    newRule: "New rule",
    noRules: "No rules yet.",
    on: "On",
    off: "Off",
    turnOn: "Turn on",
    turnOff: "Turn off",
    summary: "{counter} +{amount} on day {day} of every month, from {month}",
    summaryCap: "At most {cap} per year; the rest stays locked until it is released.",
    scope_all: "Every employee",
    scope_only: "Only: {names}",
    scope_except: "Everyone except: {names}",
    historyTitle: "History",
    noHistory: "Nothing released yet. The first release is on {date}.",
    month: "Month",
    employees: "Employees",
    total: "Total",
    addedOn: "Added on",
    undo: "Undo month",
    undoTitle: "Undo {month}?",
    undoBody: "The increase of {month} is taken off the counters of {n} employees, and this rule does not add that month again. You can restore it later.",
    undone: "Undone",
    restore: "Restore",
    editTitle: "Rule",
    name: "Name",
    defaultName: "ADV day",
    counter: "Counter",
    amount: "Amount per month",
    amountHint: "In the unit of the counter: {unit}.",
    unit_hours: "hours",
    unit_days: "days",
    fromMonth: "First month",
    fromMonthHint: "Releases start in this month. A release date in the past is added right away (at most {months} months back).",
    dayOfMonth: "Release day",
    dayOfMonthHint: "Day of the month (1 to 28) the amount is added.",
    yearTotal: "Maximum per year",
    yearTotalHint: "Optional, in {unit}. For example 12 ADV days of 8 hours: 96. Once an employee reached it in a calendar year, nothing more is added that year. Until then, what is still to come shows as locked.",
    scope: "For",
    scopeAll: "Every employee",
    scopeOnly: "Only the employees I tick",
    scopeExcept: "Everyone except the employees I tick",
    active: "Rule is on",
    activeHint: "Off: nothing is added anymore; what was added stays.",
    changeNote: "A change counts from the next increase on. Months already added keep their amount.",
    saved: "Saved.",
    savedAdded: "Saved. {n} increases were added right away.",
    deleteTitle: "Delete {name}?",
    deleteBody: "The rule is removed. A rule that already added to counters cannot be deleted; turn it off instead.",
  },
  nl: {
    title: "Automatische tellerverhogingen",
    intro: "Een regel geeft op een vaste dag van elke maand iets vrij op een teller van werknemers, bijvoorbeeld één ADV-dag van 8 uur op Betaalde inhaalrust op de 15e, hoogstens 12 dagen per jaar. Alleen wie op die dag in dienst is, krijgt het. Wat dit jaar nog komt, staat als geblokkeerd bij de tellers van de werknemer en kan nog niet opgenomen worden. Elke vrijgave wordt per maand bewaard: hieronder kan je een maand ongedaan maken.",
    newRule: "Nieuwe regel",
    noRules: "Nog geen regels.",
    on: "Aan",
    off: "Uit",
    turnOn: "Aanzetten",
    turnOff: "Uitzetten",
    summary: "{counter} +{amount} op dag {day} van elke maand, vanaf {month}",
    summaryCap: "Hoogstens {cap} per jaar; de rest blijft geblokkeerd tot het vrijgegeven wordt.",
    scope_all: "Alle werknemers",
    scope_only: "Alleen: {names}",
    scope_except: "Iedereen behalve: {names}",
    historyTitle: "Verloop",
    noHistory: "Nog niets vrijgegeven. De eerste vrijgave is op {date}.",
    month: "Maand",
    employees: "Werknemers",
    total: "Totaal",
    addedOn: "Toegevoegd op",
    undo: "Maand ongedaan maken",
    undoTitle: "{month} ongedaan maken?",
    undoBody: "De verhoging van {month} gaat van de tellers van {n} werknemers af, en deze regel voegt die maand niet opnieuw toe. Je kan ze later terugzetten.",
    undone: "Ongedaan gemaakt",
    restore: "Terugzetten",
    editTitle: "Regel",
    name: "Naam",
    defaultName: "ADV-dag",
    counter: "Teller",
    amount: "Hoeveelheid per maand",
    amountHint: "In de eenheid van de teller: {unit}.",
    unit_hours: "uren",
    unit_days: "dagen",
    fromMonth: "Eerste maand",
    fromMonthHint: "De vrijgaven starten in deze maand. Een vrijgavedatum in het verleden wordt meteen toegevoegd (hoogstens {months} maanden terug).",
    dayOfMonth: "Vrijgavedag",
    dayOfMonthHint: "Dag van de maand (1 tot 28) waarop de hoeveelheid erbij komt.",
    yearTotal: "Maximum per jaar",
    yearTotalHint: "Optioneel, in {unit}. Bijvoorbeeld 12 ADV-dagen van 8 uur: 96. Heeft een werknemer dat in een kalenderjaar bereikt, dan komt er dat jaar niets meer bij. Tot dan staat wat nog komt als geblokkeerd.",
    scope: "Voor",
    scopeAll: "Alle werknemers",
    scopeOnly: "Alleen de werknemers die ik aanvink",
    scopeExcept: "Iedereen behalve de werknemers die ik aanvink",
    active: "Regel staat aan",
    activeHint: "Uit: er komt niets meer bij; wat al toegevoegd is, blijft.",
    changeNote: "Een wijziging telt vanaf de volgende verhoging. Maanden die al toegevoegd zijn, houden hun hoeveelheid.",
    saved: "Opgeslagen.",
    savedAdded: "Opgeslagen. Er zijn meteen {n} verhogingen toegevoegd.",
    deleteTitle: "{name} verwijderen?",
    deleteBody: "De regel wordt verwijderd. Een regel die al tellers verhoogde, kan niet verwijderd worden; zet hem dan uit.",
  },
});

function thisMonth(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Brussels" }).slice(0, 7);
}

function useMonthName() {
  const locale = useLocale();
  return (month: string) => {
    const [y, m] = month.split("-").map(Number);
    return new Date(Date.UTC(y!, m! - 1, 1)).toLocaleDateString(locale, { month: "long", year: "numeric", timeZone: "UTC" });
  };
}

type Draft = Omit<AccrualRuleDto, "id" | "createdAt" | "updatedAt" | "skippedMonths">;

function bodyOf(r: AccrualRuleDto | Draft): Draft {
  return {
    name: r.name,
    active: r.active,
    counterType: r.counterType,
    amount: r.amount,
    fromMonth: r.fromMonth,
    dayOfMonth: r.dayOfMonth,
    yearTotal: r.yearTotal,
    scope: r.scope,
    employeeIds: r.employeeIds,
  };
}

/** The first release date of a rule that is still to come, "YYYY-MM-DD". */
function nextRelease(r: AccrualRuleDto): string {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Brussels" });
  let m = r.fromMonth > today.slice(0, 7) ? r.fromMonth : today.slice(0, 7);
  const day = String(r.dayOfMonth).padStart(2, "0");
  if (`${m}-${day}` < today) m = addMonths(m, 1);
  return `${m}-${day}`;
}

export function AccrualsCard() {
  const t = useT(messages);
  const c = useT(common);
  const cat = useCatalog();
  const f = useFormat();
  const amount = useLeaveAmount();
  const monthName = useMonthName();
  const queryClient = useQueryClient();
  const q = useQuery({ queryKey: ["accruals"], queryFn: () => api.get<AccrualOverviewDto>("/api/accruals") });
  const people = useQuery({ queryKey: ["employees"], queryFn: () => api.get<EmployeeListItem[]>("/api/employees") });
  const [editing, setEditing] = useState<AccrualRuleDto | "new" | null>(null);
  const [undoing, setUndoing] = useState<{ rule: AccrualRuleDto; month: string; n: number } | null>(null);
  const [deleting, setDeleting] = useState<AccrualRuleDto | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (q.isLoading) return <Loading />;
  if (q.error) return <Alert kind="error">{errorMessage(q.error)}</Alert>;
  const data = q.data!;
  const nameOf = (id: string) => people.data?.find((p) => p.id === id)?.displayName ?? "…";
  const unitOf = (type: CounterTypeKey) => COUNTER_TYPES.find((x) => x.key === type)?.unit ?? "hours";

  async function run(fn: () => Promise<unknown>) {
    setError(null);
    setInfo(null);
    try {
      await fn();
      await queryClient.invalidateQueries({ queryKey: ["accruals"] });
      await queryClient.invalidateQueries({ queryKey: ["counters"] });
      await queryClient.invalidateQueries({ queryKey: ["leave"] });
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  function scopeText(r: AccrualRuleDto) {
    const names = r.employeeIds.map(nameOf).join(", ");
    return t(`scope_${r.scope}` as "scope_all", { names });
  }

  return (
    <div className="card" style={{ maxWidth: 900 }}>
      <div className="card-header">
        <h4 style={{ margin: 0 }}>{t("title")}</h4>
        <button className="btn btn-primary" onClick={() => setEditing("new")}>
          <Icon name="add" />
          {t("newRule")}
        </button>
      </div>
      <p className="muted">{t("intro")}</p>
      {error && <Alert kind="error">{error}</Alert>}
      {info && <Alert kind="ok">{info}</Alert>}
      {data.rules.length === 0 && <p className="muted">{t("noRules")}</p>}
      {data.rules.map((r) => {
        const history = data.history.filter((h) => h.ruleId === r.id);
        const skipped = r.skippedMonths.filter((m) => !history.some((h) => h.month === m)).sort().reverse();
        return (
          <div key={r.id} className="accrual-rule">
            <div className="accrual-head">
              <div style={{ minWidth: 0 }}>
                <div className="row" style={{ gap: 8 }}>
                  <b>{r.name}</b>
                  <span className={`chip ${r.active ? "chip-ok" : "chip-muted"}`}>{r.active ? t("on") : t("off")}</span>
                </div>
                <div className="muted">
                  {t("summary", {
                    counter: cat.counter(r.counterType, r.counterType),
                    amount: amount(r.amount, unitOf(r.counterType)),
                    day: r.dayOfMonth,
                    month: monthName(r.fromMonth),
                  })}
                </div>
                {r.yearTotal != null && <div className="caption">{t("summaryCap", { cap: amount(r.yearTotal, unitOf(r.counterType)) })}</div>}
                <div className="caption">{scopeText(r)}</div>
              </div>
              <div className="card-actions">
                <button className="btn btn-secondary" onClick={() => run(() => api.put(`/api/accruals/rules/${r.id}`, { ...bodyOf(r), active: !r.active }))}>
                  {r.active ? t("turnOff") : t("turnOn")}
                </button>
                <button className="btn btn-ghost" onClick={() => setEditing(r)} aria-label={c("edit")} title={c("edit")}>
                  <Icon name="edit" />
                </button>
                <button className="btn btn-ghost" onClick={() => setDeleting(r)} aria-label={c("delete")} title={c("delete")}>
                  <Icon name="delete" />
                </button>
              </div>
            </div>
            <h5 style={{ margin: "12px 0 4px" }}>{t("historyTitle")}</h5>
            {history.length === 0 && skipped.length === 0 ? (
              <p className="caption">{t("noHistory", { date: f.date(nextRelease(r)) })}</p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t("month")}</th>
                      <th className="num">{t("employees")}</th>
                      <th className="num">{t("total")}</th>
                      <th className="hide-mobile">{t("addedOn")}</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((h) => (
                      <tr key={h.month}>
                        <td style={{ textTransform: "capitalize" }}>{monthName(h.month)}</td>
                        <td className="num">{h.employees}</td>
                        <td className="num">{amount(h.total, unitOf(r.counterType))}</td>
                        <td className="hide-mobile">{f.date(h.at.slice(0, 10))}</td>
                        <td className="num">
                          <button className="btn btn-ghost" onClick={() => setUndoing({ rule: r, month: h.month, n: h.employees })}>
                            {t("undo")}
                          </button>
                        </td>
                      </tr>
                    ))}
                    {skipped.map((m) => (
                      <tr key={m} className="ts-off">
                        <td style={{ textTransform: "capitalize" }}>{monthName(m)}</td>
                        <td className="num" colSpan={2}>
                          <span className="chip chip-muted">{t("undone")}</span>
                        </td>
                        <td className="hide-mobile" />
                        <td className="num">
                          <button className="btn btn-ghost" onClick={() => run(() => api.post(`/api/accruals/rules/${r.id}/months/${m}/restore`))}>
                            {t("restore")}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })}
      {editing && (
        <RuleDialog
          rule={editing === "new" ? null : editing}
          people={people.data ?? []}
          onClose={() => setEditing(null)}
          onSaved={async (added) => {
            setEditing(null);
            setInfo(added ? t("savedAdded", { n: added }) : t("saved"));
            await queryClient.invalidateQueries({ queryKey: ["accruals"] });
            await queryClient.invalidateQueries({ queryKey: ["counters"] });
            await queryClient.invalidateQueries({ queryKey: ["leave"] });
          }}
        />
      )}
      {undoing && (
        <Dialog
          title={t("undoTitle", { month: monthName(undoing.month) })}
          onClose={() => setUndoing(null)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setUndoing(null)}>
                {c("cancel")}
              </button>
              <button
                className="btn btn-danger"
                onClick={() => {
                  const u = undoing;
                  setUndoing(null);
                  void run(() => api.post(`/api/accruals/rules/${u.rule.id}/months/${u.month}/undo`));
                }}
              >
                {t("undo")}
              </button>
            </>
          }
        >
          <p>{t("undoBody", { month: monthName(undoing.month), n: undoing.n })}</p>
        </Dialog>
      )}
      {deleting && (
        <Dialog
          title={t("deleteTitle", { name: deleting.name })}
          onClose={() => setDeleting(null)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setDeleting(null)}>
                {c("keep")}
              </button>
              <button
                className="btn btn-danger"
                onClick={() => {
                  const d = deleting;
                  setDeleting(null);
                  void run(() => api.del(`/api/accruals/rules/${d.id}`));
                }}
              >
                {c("delete")}
              </button>
            </>
          }
        >
          <p>{t("deleteBody")}</p>
        </Dialog>
      )}
    </div>
  );
}

function RuleDialog({
  rule,
  people,
  onClose,
  onSaved,
}: {
  rule: AccrualRuleDto | null;
  people: EmployeeListItem[];
  onClose: () => void;
  onSaved: (added: number) => Promise<void>;
}) {
  const t = useT(messages);
  const c = useT(common);
  const cat = useCatalog();
  const [draft, setDraft] = useState<Draft>(
    rule
      ? bodyOf(rule)
      : {
          name: t("defaultName"),
          active: true,
          counterType: "paid_compensatory_rest",
          amount: 8,
          fromMonth: addMonths(thisMonth(), 1),
          dayOfMonth: 1,
          yearTotal: null,
          scope: "all",
          employeeIds: [],
        },
  );
  const [amountText, setAmountText] = useState(String(draft.amount));
  const [capText, setCapText] = useState(draft.yearTotal == null ? "" : String(draft.yearTotal));
  const parsedCap = capText.trim() === "" ? null : Number(capText.trim().replace(",", "."));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const unit = COUNTER_TYPES.find((x) => x.key === draft.counterType)?.unit ?? "hours";
  const parsedAmount = Number(amountText.trim().replace(",", "."));

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = { ...draft, amount: parsedAmount, yearTotal: parsedCap };
      const res = rule
        ? await api.put<{ added: number }>(`/api/accruals/rules/${rule.id}`, body)
        : await api.post<{ added: number }>("/api/accruals/rules", body);
      await onSaved(res.added);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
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
          <button type="submit" form="accrual-form" className="btn btn-primary" disabled={busy || !(parsedAmount > 0) || (parsedCap !== null && !(parsedCap > 0))}>
            {busy ? c("saving") : c("save")}
          </button>
        </>
      }
    >
      <form id="accrual-form" onSubmit={save}>
        {error && <Alert kind="error">{error}</Alert>}
        {rule && <Alert kind="info">{t("changeNote")}</Alert>}
        <Field label={t("name")} htmlFor="ac-name">
          <input id="ac-name" className="input" value={draft.name} maxLength={L.nameLength} required onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        </Field>
        <div className="grid-2">
          <Field label={t("counter")} htmlFor="ac-counter">
            <select id="ac-counter" className="input" value={draft.counterType} onChange={(e) => setDraft({ ...draft, counterType: e.target.value as CounterTypeKey })}>
              {COUNTER_TYPES.map((x) => (
                <option key={x.key} value={x.key}>
                  {cat.counter(x.key, x.label)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("amount")} htmlFor="ac-amount" hint={t("amountHint", { unit: t(`unit_${unit}` as "unit_hours") })}>
            <input id="ac-amount" className="input" inputMode="decimal" value={amountText} onChange={(e) => setAmountText(e.target.value)} required />
          </Field>
        </div>
        <div className="grid-2">
          <Field label={t("fromMonth")} htmlFor="ac-from" hint={t("fromMonthHint", { months: L.monthsBack })}>
            <input
              id="ac-from"
              className="input"
              type="month"
              value={draft.fromMonth}
              min={addMonths(thisMonth(), -L.monthsBack)}
              onChange={(e) => setDraft({ ...draft, fromMonth: e.target.value })}
              required
            />
          </Field>
          <Field label={t("dayOfMonth")} htmlFor="ac-day" hint={t("dayOfMonthHint")}>
            <select id="ac-day" className="input" value={draft.dayOfMonth} onChange={(e) => setDraft({ ...draft, dayOfMonth: Number(e.target.value) })}>
              {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label={t("yearTotal")} htmlFor="ac-cap" hint={t("yearTotalHint", { unit: t(`unit_${unit}` as "unit_hours") })}>
          <input id="ac-cap" className="input" inputMode="decimal" style={{ maxWidth: 200 }} value={capText} onChange={(e) => setCapText(e.target.value)} />
        </Field>
        <fieldset className="mail-recipients">
          <legend>{t("scope")}</legend>
          {(["all", "only", "except"] as AccrualScope[]).map((s) => (
            <label key={s} className="check-row">
              <input type="radio" name="ac-scope" checked={draft.scope === s} onChange={() => setDraft({ ...draft, scope: s })} />
              <div>{t(s === "all" ? "scopeAll" : s === "only" ? "scopeOnly" : "scopeExcept")}</div>
            </label>
          ))}
          {draft.scope !== "all" && (
            <div className="mail-recipient-list">
              {people.map((p) => (
                <label key={p.id} className="check-row">
                  <input
                    type="checkbox"
                    className="checkbox"
                    checked={draft.employeeIds.includes(p.id)}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        employeeIds: e.target.checked ? [...draft.employeeIds, p.id] : draft.employeeIds.filter((id) => id !== p.id),
                      })
                    }
                  />
                  <div>
                    {p.displayName}
                    {p.department && <div className="desc">{p.department}</div>}
                  </div>
                </label>
              ))}
            </div>
          )}
        </fieldset>
        <label className="check-row">
          <input type="checkbox" className="checkbox" checked={draft.active} onChange={(e) => setDraft({ ...draft, active: e.target.checked })} />
          <div>
            {t("active")}
            <div className="desc">{t("activeHint")}</div>
          </div>
        </label>
      </form>
    </Dialog>
  );
}
