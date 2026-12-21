import {
  LEAVE_LIMITS,
  REQUESTABLE_COUNTERS,
  defineMessages,
  type CounterDto,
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
    portion: "How much",
    portionHint: "A half day or hours is for one date only.",
    hours: "Hours",
    hoursHint: "For example 2 or 3.5.",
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
    portion: "Hoeveel",
    portionHint: "Een halve dag of uren kan alleen voor één datum.",
    hours: "Uren",
    hoursHint: "Bijvoorbeeld 2 of 3,5.",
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

/** Hours typed as "3,5" or "3.5" -> minutes, or null when empty or not a number. */
function minutesOf(text: string): number | null {
  const n = Number(text.trim().replace(",", "."));
  return text.trim() && Number.isFinite(n) && n > 0 ? Math.round(n * 60) : null;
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
  const [hours, setHours] = useState("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const oneDay = from === to;
  const effectivePortion: LeavePortion = oneDay ? portion : "full";
  const minutes = effectivePortion === "hours" ? minutesOf(hours) : null;
  const body = { counterType, from, to, portion: effectivePortion, minutes, comment };
  const ready = Boolean(from && to && to >= from && (effectivePortion !== "hours" || minutes));

  const preview = useQuery({
    queryKey: ["leave", "preview", counterType, from, to, effectivePortion, minutes],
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
        <div className="grid-2">
          <Field label={t("from")} htmlFor="lr-from">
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
          <Field label={t("to")} htmlFor="lr-to">
            <input id="lr-to" className="input" type="date" value={to} min={from} required onChange={(e) => setTo(e.target.value)} />
          </Field>
        </div>
        <Field label={t("portion")} htmlFor="lr-portion" hint={oneDay ? undefined : t("portionHint")}>
          <select id="lr-portion" className="input" value={effectivePortion} disabled={!oneDay} onChange={(e) => setPortion(e.target.value as LeavePortion)}>
            <option value="full">{l("portion_full")}</option>
            <option value="half">{l("portion_half")}</option>
            <option value="hours">{l("portion_hours")}</option>
          </select>
        </Field>
        {effectivePortion === "hours" && (
          <Field label={t("hours")} htmlFor="lr-hours" hint={t("hoursHint")}>
            <input id="lr-hours" className="input" inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value)} required />
          </Field>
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
        </Alert>
      )}
    </Dialog>
  );
}
