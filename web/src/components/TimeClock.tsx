import { ORG_TIME_ZONE, defineMessages, formatMinutes, type BreakQuestion, type ClockStateDto } from "@tikklok/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useLocale, useT } from "../i18n";
import { useFormat } from "../lib/format";
import { common } from "../i18n/common";
import { ApiError, api, errorMessage } from "../lib/api";
import { Alert, Dialog, Field, Icon } from "./ui";

const messages = defineMessages({
  en: {
    clockIn: "Clock in",
    clockOut: "Clock out",
    missed: "Not clocked out on {date}. Fill in your end time.",
    missedMany: "Not clocked out on {n} days. Fill in your end times.",
    inSince: "In since {time}",
    out: "Not clocked in",
    lastOut: "Out at {time}",
    breakTitle: "Did you take a break?",
    breakBody: "Today was planned as a half day of {planned}, and you have been in for {span}. Time beyond the plan counts as overtime, unless you took a break.",
    noBreak: "No break",
    minutes30: "30 minutes",
    other: "Other",
    breakMinutes: "Break (minutes)",
    confirm: "Clock out",
  },
  nl: {
    clockIn: "Intikken",
    clockOut: "Uittikken",
    missed: "Niet uitgetikt op {date}. Vul je eindtijd in.",
    missedMany: "{n} dagen niet uitgetikt. Vul je eindtijden in.",
    inSince: "Binnen sinds {time}",
    out: "Niet ingetikt",
    lastOut: "Uit om {time}",
    breakTitle: "Heb je pauze genomen?",
    breakBody: "Vandaag was een halve dag van {planned} gepland, en je bent {span} binnen. Tijd buiten de planning telt als overuren, tenzij je pauze nam.",
    noBreak: "Geen pauze",
    minutes30: "30 minuten",
    other: "Andere",
    breakMinutes: "Pauze (minuten)",
    confirm: "Uittikken",
  },
});

export function useClock() {
  return useQuery({
    queryKey: ["clock"],
    queryFn: () => api.get<ClockStateDto>("/api/time/clock"),
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}

function hhmmLocal(iso: string, locale: string): string {
  return new Date(iso).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", timeZone: ORG_TIME_ZONE });
}

/**
 * The clock-in / clock-out button. Always visible for an employee: in the
 * sidebar on a PC and in the bottom bar on a phone (`compact`).
 */
export function TimeClock({ compact = false }: { compact?: boolean }) {
  const t = useT(messages);
  const c = useT(common);
  const clock = useClock();
  const locale = useLocale();
  const f = useFormat();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [question, setQuestion] = useState<BreakQuestion | null>(null);
  const [choice, setChoice] = useState<"0" | "30" | "other">("30");
  const [other, setOther] = useState("45");

  useEffect(() => {
    if (!error) return;
    const id = setTimeout(() => setError(null), 8000);
    return () => clearTimeout(id);
  }, [error]);

  const state = clock.data;
  if (!state?.employeeId) return null;

  async function punch(action: "in" | "out", breakMinutes?: number) {
    setBusy(true);
    setError(null);
    try {
      const next = await api.post<ClockStateDto>("/api/time/clock", { action, breakMinutes });
      queryClient.setQueryData(["clock"], next);
      setQuestion(null);
      await queryClient.invalidateQueries({ queryKey: ["timesheet"] });
    } catch (err) {
      if (err instanceof ApiError && err.code === "break_question") {
        setQuestion(err.data?.question as BreakQuestion);
      } else {
        setError(errorMessage(err));
        await queryClient.invalidateQueries({ queryKey: ["clock"] });
      }
    } finally {
      setBusy(false);
    }
  }

  const action = state.clockedIn ? "out" : "in";
  const lastOut = [...state.today].reverse().find((p) => p.kind === "out");
  const status = state.clockedIn && state.since ? t("inSince", { time: hhmmLocal(state.since, locale) }) : lastOut ? t("lastOut", { time: lastOut.time }) : t("out");

  const missed = state.missedClockOut;
  const missedText = missed.length === 1 ? t("missed", { date: f.date(missed[0]!) }) : t("missedMany", { n: missed.length });
  const missedLink = missed.length ? `/time/${state.employeeId}?month=${missed[0]!.slice(0, 7)}` : "";

  return (
    <>
      {compact ? (
        <button className={`clock-compact ${state.clockedIn ? "is-in" : ""}`} onClick={() => punch(action)} disabled={busy} title={missed.length ? `${status} · ${missedText}` : status}>
          {missed.length > 0 && <span className="clock-badge" aria-label={missedText} />}
          <Icon name={state.clockedIn ? "logout" : "login"} />
          {state.clockedIn ? t("clockOut") : t("clockIn")}
        </button>
      ) : (
        <div className={`clock-card ${state.clockedIn ? "is-in" : ""}`}>
          <div className="clock-status">
            <span className="clock-dot" aria-hidden="true" />
            {status}
          </div>
          <button className={`btn ${state.clockedIn ? "btn-secondary" : "btn-primary"} btn-block`} onClick={() => punch(action)} disabled={busy}>
            <Icon name={state.clockedIn ? "logout" : "login"} />
            {state.clockedIn ? t("clockOut") : t("clockIn")}
          </button>
          {missed.length > 0 && (
            <Link className="clock-missed" to={missedLink}>
              {missedText}
            </Link>
          )}
        </div>
      )}
      {error && (
        <div className="clock-error">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      {question && (
        <Dialog
          title={t("breakTitle")}
          onClose={() => setQuestion(null)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setQuestion(null)}>
                {c("cancel")}
              </button>
              <button
                className="btn btn-primary"
                disabled={busy || (choice === "other" && !(Number(other) >= 0 && Number(other) <= 240))}
                onClick={() => punch("out", choice === "other" ? Math.round(Number(other)) : Number(choice))}
              >
                {t("confirm")}
              </button>
            </>
          }
        >
          <p>{t("breakBody", { planned: formatMinutes(question.plannedMinutes), span: formatMinutes(question.spanMinutes) })}</p>
          <div className="choice-row" role="radiogroup">
            {(["0", "30", "other"] as const).map((v) => (
              <label key={v} className={`choice ${choice === v ? "selected" : ""}`}>
                <input type="radio" name="break" checked={choice === v} onChange={() => setChoice(v)} />
                {v === "0" ? t("noBreak") : v === "30" ? t("minutes30") : t("other")}
              </label>
            ))}
          </div>
          {choice === "other" && (
            <Field label={t("breakMinutes")} htmlFor="break-other">
              <input id="break-other" className="input" type="number" min={0} max={240} value={other} onChange={(e) => setOther(e.target.value)} />
            </Field>
          )}
        </Dialog>
      )}
    </>
  );
}
