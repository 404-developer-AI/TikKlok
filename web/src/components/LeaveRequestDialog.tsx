import {
  LEAVE_LIMITS,
  REQUESTABLE_COUNTERS,
  defineMessages,
  type CounterDto,
  type HalfDayPart,
  type LeavePortion,
  type LeavePreviewDto,
} from "@tikklok/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useCatalog } from "../i18n/catalog";
import { common } from "../i18n/common";
import { leaveMessages, useLeaveAmount } from "../i18n/leave";
import { useT } from "../i18n";
import { api, errorMessage } from "../lib/api";
import { useFormat } from "../lib/format";
import { useLeaveYear } from "./LeaveCounters";
import { Alert, Dialog, Field } from "./ui";

const messages = defineMessages({
  en: {
    title: "Request leave",
    counter: "Counter",
    remainingNow: "{n} remaining in {year}",
    from: "From",
    to: "To",
    date: "Date",
    portion: "What",
    part: "Part of the day",
    startTime: "From",
    endTime: "Until",
    timesHint: "Only your planned time in between counts; a break does not.",
    spanNote: "In your calendar: {start}–{end}.",
    comment: "Comment",
    commentHint: "Optional. Your employer and HR see it.",
    preview: "{n} working days, {amount}. Weekends, public holidays and days off do not count.",
    previewOne: "1 working day, {amount}.",
    remainingAfter: "Remaining after approval: {amount}.",
    belowZero: "This counter goes below zero once approved ({amount}). You can still send the request; HR or your employer decides.",
    send: "Send request",
    sending: "Sending…",
  },
  nl: {
    title: "Verlof aanvragen",
    counter: "Teller",
    remainingNow: "{n} resterend in {year}",
    from: "Van",
    to: "Tot en met",
    date: "Datum",
    portion: "Wat",
    part: "Deel van de dag",
    startTime: "Van",
    endTime: "Tot",
    timesHint: "Alleen je geplande tijd daartussen telt; een pauze niet.",
    spanNote: "In je agenda: {start}–{end}.",
    comment: "Opmerking",
    commentHint: "Optioneel. Je werkgever en HR zien ze.",
    preview: "{n} werkdagen, {amount}. Weekends, feestdagen en vrije dagen tellen niet mee.",
    previewOne: "1 werkdag, {amount}.",
    remainingAfter: "Resterend na goedkeuring: {amount}.",
    belowZero: "Deze teller gaat na goedkeuring onder nul ({amount}). Je kan de aanvraag toch versturen; HR of je werkgever beslist.",
    send: "Aanvraag versturen",
    sending: "Versturen…",
  },
});

function today(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Brussels" });
}

export function LeaveRequestDialog({
  countersByYear,
  onClose,
}: {
  /** Counters per year that are already loaded (this year and next year). */
  countersByYear: Record<number, CounterDto[]>;
  onClose: () => void;
}) {
  const t = useT(messages);
  const l = useT(leaveMessages);
  const c = useT(common);
  const cat = useCatalog();
  const f = useFormat();
  const amount = useLeaveAmount();
  const queryClient = useQueryClient();
  const [from, setFrom] = useState(today);
  // The balances shown follow the year of the start date (a request stays within one year).
  const loadedYears = Object.keys(countersByYear).map(Number).sort();
  const parsedYear = Number(from.slice(0, 4));
  const year = from && parsedYear >= 2000 && parsedYear <= 2100 ? parsedYear : loadedYears[0]!;
  const other = useLeaveYear(year, !countersByYear[year]);
  const counters = countersByYear[year] ?? other.data?.counters ?? countersByYear[loadedYears[0]!]!;
  const balanceKnown = Boolean(countersByYear[year] ?? other.data);
  const options = counters.filter((x) => (REQUESTABLE_COUNTERS as readonly string[]).includes(x.type));
  const [counterType, setCounterType] = useState(options[0]?.type ?? "statutory_holiday");
  const [to, setTo] = useState(today);
  const [portion, setPortion] = useState<LeavePortion>("full");
  const [halfPart, setHalfPart] = useState<HalfDayPart>("am");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A half day or hours is on one date: "to" follows "from".
  const end = portion === "full" ? to : from;
  const body = {
    counterType,
    from,
    to: end,
    portion,
    halfPart: portion === "half" ? halfPart : null,
    startTime: portion === "hours" ? startTime : null,
    endTime: portion === "hours" ? endTime : null,
    comment,
  };
  const ready = Boolean(from && end && end >= from && (portion !== "hours" || (startTime && endTime && endTime > startTime)));

  const preview = useQuery({
    queryKey: ["leave", "preview", counterType, from, end, portion, body.halfPart, body.startTime, body.endTime],
    queryFn: () => api.post<LeavePreviewDto>("/api/leave/preview", body),
    enabled: ready,
    retry: false,
  });

  async function send(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post("/api/leave/requests", body);
      await queryClient.invalidateQueries({ queryKey: ["leave"] });
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  const p = preview.data;
  return (
    <Dialog
      title={t("title")}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            {c("cancel")}
          </button>
          <button type="submit" form="leave-form" className="btn btn-primary" disabled={busy || !ready || !p}>
            {busy ? t("sending") : t("send")}
          </button>
        </>
      }
    >
      {error && <Alert kind="error">{error}</Alert>}
      <form id="leave-form" onSubmit={send}>
        <Field label={t("counter")} htmlFor="lr-counter">
          <select id="lr-counter" className="input" value={counterType} onChange={(e) => setCounterType(e.target.value as typeof counterType)}>
            {options.map((o) => (
              <option key={o.type} value={o.type}>
                {cat.counter(o.type, o.label)}
                {balanceKnown ? ` · ${t("remainingNow", { n: amount(o.remaining, o.unit), year })}` : ""}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("portion")} htmlFor="lr-portion">
          <select id="lr-portion" className="input" value={portion} onChange={(e) => setPortion(e.target.value as LeavePortion)}>
            <option value="full">{l("portion_full")}</option>
            <option value="half">{l("portion_half")}</option>
            <option value="hours">{l("portion_hours")}</option>
          </select>
        </Field>
        <div className="grid-2">
          <Field label={portion === "full" ? t("from") : t("date")} htmlFor="lr-from">
            <input
              id="lr-from"
              className="input"
              type="date"
              value={from}
              required
              onChange={(e) => {
                setFrom(e.target.value);
                if (!to || to < e.target.value) setTo(e.target.value);
              }}
            />
          </Field>
          {portion === "full" && (
            <Field label={t("to")} htmlFor="lr-to">
              <input id="lr-to" className="input" type="date" value={to} min={from} required onChange={(e) => setTo(e.target.value)} />
            </Field>
          )}
          {portion === "half" && (
            <Field label={t("part")} htmlFor="lr-part">
              <select id="lr-part" className="input" value={halfPart} onChange={(e) => setHalfPart(e.target.value as HalfDayPart)}>
                <option value="am">{l("half_am")}</option>
                <option value="pm">{l("half_pm")}</option>
              </select>
            </Field>
          )}
        </div>
        {portion === "hours" && (
          <div className="grid-2">
            <Field label={t("startTime")} htmlFor="lr-start" hint={t("timesHint")}>
              <input id="lr-start" className="input" type="time" step={300} value={startTime} required onChange={(e) => setStartTime(e.target.value)} />
            </Field>
            <Field label={t("endTime")} htmlFor="lr-end">
              <input id="lr-end" className="input" type="time" step={300} value={endTime} min={startTime} required onChange={(e) => setEndTime(e.target.value)} />
            </Field>
          </div>
        )}
        <Field label={t("comment")} htmlFor="lr-comment" hint={t("commentHint")}>
          <textarea id="lr-comment" className="input" rows={2} maxLength={LEAVE_LIMITS.commentLength} value={comment} onChange={(e) => setComment(e.target.value)} />
        </Field>
      </form>
      {ready && preview.error && <Alert kind="warning">{errorMessage(preview.error)}</Alert>}
      {p && (
        <Alert kind={p.remainingAfter < 0 ? "warning" : "info"}>
          {p.days.length === 1 ? t("previewOne", { amount: amount(p.amount, p.unit) }) : t("preview", { n: p.days.length, amount: amount(p.amount, p.unit) })}{" "}
          {p.remainingAfter < 0 ? t("belowZero", { amount: amount(p.remainingAfter, p.unit) }) : t("remainingAfter", { amount: amount(p.remainingAfter, p.unit) })}
          {p.days.length > 1 && <div className="caption">{p.days.map((d) => f.date(d.date)).join(", ")}</div>}
          {p.span && <div className="caption">{t("spanNote", { start: p.span.start, end: p.span.end })}</div>}
        </Alert>
      )}
    </Dialog>
  );
}
