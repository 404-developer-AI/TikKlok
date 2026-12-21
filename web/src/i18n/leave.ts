import { defineMessages, type CounterUnit } from "@tikklok/shared";
import { useFormat } from "../lib/format";
import { useT } from "./index";

/** Words about leave used on the leave page, the home page, the hours and the request dialog. */
export const leaveMessages = defineMessages({
  en: {
    status_pending: "Waiting",
    status_approved: "Approved",
    status_refused: "Refused",
    status_withdrawn: "Withdrawn",
    status_cancelled: "Cancelled",
    portion_full: "Whole days",
    portion_half: "Half day",
    portion_hours: "Hours",
    half_am: "Morning",
    half_pm: "Afternoon",
    kindCancel: "Cancellation",
    cancelPending: "Cancellation waiting",
    belowZero: "Below zero",
    belowZeroTitle: "Once approved, this counter goes below zero.",
    unitHours: "{n} h",
    unitDays: "{n} d",
    countersTitle: "Your counters",
    countersEmpty: "No balance on any counter yet. HR sets the start balances at the beginning of the year.",
    remaining: "Remaining",
    lockedNote: "{n} locked; next {next} on {date}",
    requested: "Requested",
    requestedNote: "{n} waiting",
  },
  nl: {
    status_pending: "Wacht",
    status_approved: "Goedgekeurd",
    status_refused: "Geweigerd",
    status_withdrawn: "Ingetrokken",
    status_cancelled: "Geannuleerd",
    portion_full: "Hele dagen",
    portion_half: "Halve dag",
    portion_hours: "Uren",
    half_am: "Voormiddag",
    half_pm: "Namiddag",
    kindCancel: "Annulering",
    cancelPending: "Annulering wacht",
    belowZero: "Onder nul",
    belowZeroTitle: "Na goedkeuring gaat deze teller onder nul.",
    unitHours: "{n} u",
    unitDays: "{n} d",
    countersTitle: "Je tellers",
    countersEmpty: "Er staat nog geen saldo op je tellers. HR vult de startsaldo's in aan het begin van het jaar.",
    remaining: "Resterend",
    lockedNote: "{n} geblokkeerd; volgende {next} op {date}",
    requested: "Aangevraagd",
    requestedNote: "{n} wacht",
  },
});

/** An amount in a counter's unit: "7,60 u" or "1,50 d". */
export function useLeaveAmount() {
  const t = useT(leaveMessages);
  const f = useFormat();
  return (n: number, unit: CounterUnit) => t(unit === "days" ? "unitDays" : "unitHours", { n: f.number(n, 2) });
}
