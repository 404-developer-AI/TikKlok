import { COUNTER_TYPES, LEAVE_LIMITS, defineMessages, formatMinutes, type CounterTypeKey, type TimeDayDto } from "@tikklok/shared";
import { useCatalog } from "../i18n/catalog";
import { useT } from "../i18n";
import { useFormat } from "../lib/format";
import { Icon } from "./ui";

const messages = defineMessages({
  en: {
    title: "Leave",
    none: "No leave on this day.",
    hours: "Hours",
    add: "Add leave",
    wholeDay: "Whole day ({time})",
    remove: "Remove",
    fromRequest: "from a request",
    hint: "Approved leave counts next to the worked time. Requests add their leave here once approved.",
  },
  nl: {
    title: "Verlof",
    none: "Geen verlof op deze dag.",
    hours: "Uren",
    add: "Verlof toevoegen",
    wholeDay: "Hele dag ({time})",
    remove: "Verwijderen",
    fromRequest: "uit een aanvraag",
    hint: "Goedgekeurd verlof telt mee naast de gewerkte tijd. Aanvragen zetten hun verlof hier na goedkeuring.",
  },
});

export interface LeaveLine {
  counterType: CounterTypeKey;
  /** Hours as typed ("3,5"). */
  hours: string;
  fromRequest: boolean;
}

export function linesOf(day: TimeDayDto, decimals: (n: number) => string): LeaveLine[] {
  return day.leave.map((l) => ({ counterType: l.counterType, hours: decimals(l.minutes / 60), fromRequest: l.requestId !== null }));
}

/** "3,5" -> 210; null when empty, not a number or out of range. */
export function lineMinutes(hours: string): number | null {
  const n = Number(hours.trim().replace(",", "."));
  const m = Math.round(n * 60);
  return hours.trim() && Number.isFinite(n) && m >= 1 && m <= LEAVE_LIMITS.minutesPerDayMax ? m : null;
}

/** Leave lines of one day: read-only for the employee, editable for HR and the employer. */
export function DayLeaveSection({
  day,
  lines,
  editable,
  onChange,
}: {
  day: TimeDayDto;
  lines: LeaveLine[];
  editable: boolean;
  onChange: (lines: LeaveLine[]) => void;
}) {
  const t = useT(messages);
  const cat = useCatalog();
  const f = useFormat();
  const set = (i: number, patch: Partial<LeaveLine>) => onChange(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const planned = day.planned.minutes;

  if (!editable && lines.length === 0) return null;
  return (
    <>
      <h4>{t("title")}</h4>
      {lines.length === 0 && <p className="muted">{t("none")}</p>}
      <div className="leave-lines">
        {lines.map((l, i) => (
          <div key={i} className="leave-line">
            <select
              className="input"
              aria-label={t("title")}
              value={l.counterType}
              disabled={!editable}
              onChange={(e) => set(i, { counterType: e.target.value as CounterTypeKey, fromRequest: false })}
            >
              {COUNTER_TYPES.map((c) => (
                <option key={c.key} value={c.key}>
                  {cat.counter(c.key, c.label)}
                </option>
              ))}
            </select>
            <input
              className="input"
              inputMode="decimal"
              aria-label={t("hours")}
              placeholder={t("hours")}
              value={l.hours}
              disabled={!editable}
              aria-invalid={l.hours.trim() !== "" && lineMinutes(l.hours) === null}
              onChange={(e) => set(i, { hours: e.target.value })}
            />
            {editable ? (
              <button type="button" className="btn btn-ghost" title={t("remove")} aria-label={t("remove")} onClick={() => onChange(lines.filter((_, j) => j !== i))}>
                <Icon name="close" />
              </button>
            ) : (
              <span className="caption">{l.fromRequest ? t("fromRequest") : ""}</span>
            )}
          </div>
        ))}
      </div>
      {editable && lines.length < LEAVE_LIMITS.entriesPerDay && (
        <div className="row" style={{ marginBottom: 8 }}>
          <button type="button" className="btn btn-secondary" onClick={() => onChange([...lines, { counterType: "sickness", hours: "", fromRequest: false }])}>
            <Icon name="add" />
            {t("add")}
          </button>
          {planned > 0 && (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => onChange([...lines, { counterType: "sickness", hours: f.number(planned / 60, 2), fromRequest: false }])}
            >
              {t("wholeDay", { time: formatMinutes(planned) })}
            </button>
          )}
        </div>
      )}
      {editable && <p className="caption">{t("hint")}</p>}
    </>
  );
}
