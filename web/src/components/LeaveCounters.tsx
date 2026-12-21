import type { CounterDto, LeaveRequestDto } from "@tikklok/shared";
import { useQuery } from "@tanstack/react-query";
import { useCatalog } from "../i18n/catalog";
import { leaveMessages, useLeaveAmount } from "../i18n/leave";
import { useT } from "../i18n";
import { api } from "../lib/api";
import { useFormat } from "../lib/format";

export interface MyLeave {
  employeeId: string | null;
  year: number;
  counters: CounterDto[];
  /** The counters of the year after `year`. */
  next: { year: number; counters: CounterDto[] };
  requests: LeaveRequestDto[];
}

/** The signed-in employee's counters and requests (home page and leave page share it). */
export function useMyLeave(enabled = true) {
  return useQuery({ queryKey: ["leave", "me"], queryFn: () => api.get<MyLeave>("/api/leave/me"), enabled });
}

/** The counters of any year, for a request in a year further ahead. */
export function useLeaveYear(year: number, enabled: boolean) {
  return useQuery({ queryKey: ["leave", "me", year], queryFn: () => api.get<MyLeave>(`/api/leave/me?year=${year}`), enabled });
}

/** True when a counter has a balance or a pending request. */
export function hasBalance(counters: CounterDto[]): boolean {
  return counters.some((c) => c.remaining !== 0 || c.requested !== 0 || c.locked > 0);
}

/** Counters with a balance or a pending request; counters at 0 are left out. */
export function LeaveCounters({ counters }: { counters: CounterDto[] }) {
  const t = useT(leaveMessages);
  const cat = useCatalog();
  const amount = useLeaveAmount();
  const f = useFormat();
  const shown = counters.filter((c) => c.remaining !== 0 || c.requested !== 0 || c.locked > 0);
  if (!shown.length) return <p className="muted">{t("countersEmpty")}</p>;
  return (
    <div className="leave-counters">
      {shown.map((c) => (
        <div key={c.type} className={`stat ${c.remaining - c.requested < 0 ? "stat-warning" : ""}`}>
          <div className="stat-label">{cat.counter(c.type, c.label)}</div>
          <div className="stat-value">{amount(c.remaining, c.unit)}</div>
          {c.requested !== 0 && <div className="caption">{t("requestedNote", { n: amount(c.requested, c.unit) })}</div>}
          {c.locked > 0 && (
            <div className="caption">
              {t("lockedNote", {
                n: amount(c.locked, c.unit),
                next: amount(c.nextRelease?.amount ?? 0, c.unit),
                date: c.nextRelease ? f.date(c.nextRelease.date) : "",
              })}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
