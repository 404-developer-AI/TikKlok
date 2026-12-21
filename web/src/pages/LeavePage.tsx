import { LEAVE_LIMITS, defineMessages, type LeaveRequestDto, type MeResponse } from "@tikklok/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { LeaveCounters, useMyLeave } from "../components/LeaveCounters";
import { LeaveRequestDialog } from "../components/LeaveRequestDialog";
import { Alert, Dialog, Field, Icon, Loading, PageHeader } from "../components/ui";
import { useCatalog } from "../i18n/catalog";
import { common } from "../i18n/common";
import { leaveMessages, useLeaveAmount } from "../i18n/leave";
import { useT } from "../i18n";
import { api, errorMessage } from "../lib/api";
import { can } from "../lib/auth";
import { useFormat } from "../lib/format";

const messages = defineMessages({
  en: {
    title: "Leave",
    subtitle: "Request leave and follow your requests. Your employer or HR approves them.",
    managerSubtitle: "Leave requests of every employee.",
    request: "Request leave",
    tabMine: "Your leave",
    tabPending: "To decide",
    tabDecided: "Decided",
    yourRequests: "Your requests",
    noRequests: "No requests yet.",
    nothingPending: "No requests waiting for a decision.",
    nothingDecided: "No decided requests yet.",
    notAnEmployee: "Your account is not linked to an employee, so you have no counters. Ask HR to import you as an employee.",
    employee: "Employee",
    counter: "Counter",
    period: "Period",
    amount: "Amount",
    status: "Status",
    comment: "Comment",
    decidedBy: "By {name}",
    withdraw: "Withdraw",
    askCancel: "Ask to cancel",
    approve: "Approve",
    refuse: "Refuse",
    cancelTitle: "Ask to cancel this leave",
    cancelText: "Your employer or HR decides on the cancellation. Until then the leave stays approved.",
    approveTitle: "Approve request of {name}",
    refuseTitle: "Refuse request of {name}",
    note: "Note for the employee",
    noteHint: "Optional. The employee sees it with the decision.",
    send: "Send",
    yourOwn: "Your own request",
  },
  nl: {
    title: "Verlof",
    subtitle: "Vraag verlof aan en volg je aanvragen op. Je werkgever of HR keurt ze goed.",
    managerSubtitle: "Verlofaanvragen van alle werknemers.",
    request: "Verlof aanvragen",
    tabMine: "Je verlof",
    tabPending: "Te beslissen",
    tabDecided: "Beslist",
    yourRequests: "Je aanvragen",
    noRequests: "Nog geen aanvragen.",
    nothingPending: "Er wachten geen aanvragen op een beslissing.",
    nothingDecided: "Nog geen besliste aanvragen.",
    notAnEmployee: "Je account is niet aan een werknemer gekoppeld, dus je hebt geen tellers. Vraag HR om je als werknemer te importeren.",
    employee: "Werknemer",
    counter: "Teller",
    period: "Periode",
    amount: "Hoeveelheid",
    status: "Status",
    comment: "Opmerking",
    decidedBy: "Door {name}",
    withdraw: "Intrekken",
    askCancel: "Annulering vragen",
    approve: "Goedkeuren",
    refuse: "Weigeren",
    cancelTitle: "Vragen om dit verlof te annuleren",
    cancelText: "Je werkgever of HR beslist over de annulering. Tot dan blijft het verlof goedgekeurd.",
    approveTitle: "Aanvraag van {name} goedkeuren",
    refuseTitle: "Aanvraag van {name} weigeren",
    note: "Opmerking voor de werknemer",
    noteHint: "Optioneel. De werknemer ziet ze bij de beslissing.",
    send: "Versturen",
    yourOwn: "Je eigen aanvraag",
  },
});

type Tab = "mine" | "pending" | "decided";

export function LeavePage({ me }: { me: MeResponse }) {
  const t = useT(messages);
  const mayRequest = can(me, "leave.request");
  const mayView = can(me, "leave.view");
  const [tab, setTab] = useState<Tab>(mayRequest ? "mine" : "pending");
  const mine = useMyLeave(mayRequest);
  const pending = useQuery({
    queryKey: ["leave", "requests", "pending"],
    queryFn: () => api.get<LeaveRequestDto[]>("/api/leave/requests?status=pending"),
    enabled: mayView,
  });
  const ownId = mine.data?.employeeId ?? null;
  const toDecide = (pending.data ?? []).filter((r) => r.employeeId !== ownId).length;

  return (
    <>
      <PageHeader title={t("title")} subtitle={mayRequest ? t("subtitle") : t("managerSubtitle")} />
      {mayRequest && mayView && (
        <div className="tabs" role="tablist">
          {(["mine", "pending", "decided"] as const).map((k) => (
            <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "active" : ""} onClick={() => setTab(k)}>
              {t(k === "mine" ? "tabMine" : k === "pending" ? "tabPending" : "tabDecided")}
              {k === "pending" && toDecide > 0 && <span className="chip chip-warning chip-inline">{toDecide}</span>}
            </button>
          ))}
        </div>
      )}
      {!mayRequest && mayView && (
        <div className="tabs" role="tablist">
          {(["pending", "decided"] as const).map((k) => (
            <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "active" : ""} onClick={() => setTab(k)}>
              {t(k === "pending" ? "tabPending" : "tabDecided")}
            </button>
          ))}
        </div>
      )}
      {tab === "mine" && mayRequest && <MyLeaveSection />}
      {tab === "pending" && mayView && <RequestsSection me={me} status="pending" ownId={ownId} />}
      {tab === "decided" && mayView && <RequestsSection me={me} status="decided" ownId={ownId} />}
    </>
  );
}

function usePeriod() {
  const f = useFormat();
  const l = useT(leaveMessages);
  return (r: LeaveRequestDto) => {
    const dates = r.from === r.to ? f.date(r.from) : `${f.date(r.from)} – ${f.date(r.to)}`;
    if (r.portion === "full") return dates;
    if (r.portion === "half" && r.halfPart) return `${dates} · ${l(r.halfPart === "am" ? "half_am" : "half_pm")}`;
    if (r.portion === "hours" && r.startTime && r.endTime) return `${dates} · ${r.startTime}–${r.endTime}`;
    return `${dates} · ${l(`portion_${r.portion}`)}`;
  };
}

function StatusChips({ r }: { r: LeaveRequestDto }) {
  const l = useT(leaveMessages);
  const kind = { pending: "chip-warning", approved: "chip-ok", refused: "chip-error", withdrawn: "chip-muted", cancelled: "chip-muted" }[r.status];
  return (
    <div className="chips">
      {r.kind === "cancel" && <span className="chip chip-info">{l("kindCancel")}</span>}
      <span className={`chip ${kind}`}>{l(`status_${r.status}`)}</span>
      {r.cancelPending && <span className="chip chip-warning">{l("cancelPending")}</span>}
      {r.belowZero && (
        <span className="chip chip-error" title={l("belowZeroTitle")}>
          {l("belowZero")}
        </span>
      )}
    </div>
  );
}

function MyLeaveSection() {
  const t = useT(messages);
  const l = useT(leaveMessages);
  const cat = useCatalog();
  const amount = useLeaveAmount();
  const period = usePeriod();
  const queryClient = useQueryClient();
  const q = useMyLeave();
  const [requesting, setRequesting] = useState(false);
  const [cancelling, setCancelling] = useState<LeaveRequestDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (q.isLoading) return <Loading />;
  if (q.error) return <Alert kind="error">{errorMessage(q.error)}</Alert>;
  const data = q.data!;
  if (!data.employeeId) return <Alert kind="info">{t("notAnEmployee")}</Alert>;

  async function withdraw(r: LeaveRequestDto) {
    setError(null);
    try {
      await api.post(`/api/leave/requests/${r.id}/withdraw`);
      await queryClient.invalidateQueries({ queryKey: ["leave"] });
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <>
      <div className="row" style={{ marginBottom: 12, justifyContent: "flex-end" }}>
        <button className="btn btn-primary" onClick={() => setRequesting(true)}>
          <Icon name="add" />
          {t("request")}
        </button>
      </div>
      <div className="leave-years">
        <div className="card">
          <h4>
            {l("countersTitle")} {data.year}
          </h4>
          <LeaveCounters counters={data.counters} />
        </div>
        <div className="card">
          <h4>
            {l("countersTitle")} {data.next.year}
          </h4>
          <LeaveCounters counters={data.next.counters} />
        </div>
      </div>
      {error && <Alert kind="error">{error}</Alert>}
      <h4>{t("yourRequests")}</h4>
      {data.requests.length === 0 ? (
        <p className="muted">{t("noRequests")}</p>
      ) : (
        <div className="card" style={{ padding: 0 }}>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("counter")}</th>
                  <th>{t("period")}</th>
                  <th className="num">{t("amount")}</th>
                  <th>{t("status")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.requests.map((r) => (
                  <tr key={r.id}>
                    <td>{cat.counter(r.counterType, r.counterType)}</td>
                    <td>{period(r)}</td>
                    <td className="num">{amount(r.amount, r.unit)}</td>
                    <td>
                      <StatusChips r={r} />
                      {r.decisionNote && <div className="caption">{r.decisionNote}</div>}
                    </td>
                    <td className="num">
                      {r.status === "pending" && (
                        <button className="btn btn-ghost" onClick={() => withdraw(r)}>
                          {t("withdraw")}
                        </button>
                      )}
                      {r.status === "approved" && r.kind === "take" && !r.cancelPending && (
                        <button className="btn btn-ghost" onClick={() => setCancelling(r)}>
                          {t("askCancel")}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {requesting && (
        <LeaveRequestDialog
          countersByYear={{ [data.year]: data.counters, [data.next.year]: data.next.counters }}
          onClose={() => setRequesting(false)}
        />
      )}
      {cancelling && (
        <NoteDialog
          title={t("cancelTitle")}
          text={t("cancelText")}
          label={t("comment")}
          submit={t("send")}
          onClose={() => setCancelling(null)}
          onSubmit={(note) => api.post(`/api/leave/requests/${cancelling.id}/cancel`, { comment: note })}
        />
      )}
    </>
  );
}

function RequestsSection({ me, status, ownId }: { me: MeResponse; status: "pending" | "decided"; ownId: string | null }) {
  const t = useT(messages);
  const cat = useCatalog();
  const amount = useLeaveAmount();
  const period = usePeriod();
  const q = useQuery({
    queryKey: ["leave", "requests", status],
    queryFn: () => api.get<LeaveRequestDto[]>(`/api/leave/requests?status=${status}`),
    refetchInterval: 60_000,
  });
  const [deciding, setDeciding] = useState<{ r: LeaveRequestDto; approve: boolean } | null>(null);
  const mayApprove = can(me, "leave.approve");

  if (q.isLoading) return <Loading />;
  if (q.error) return <Alert kind="error">{errorMessage(q.error)}</Alert>;
  if (!q.data?.length) return <p className="muted">{t(status === "pending" ? "nothingPending" : "nothingDecided")}</p>;

  return (
    <>
      <div className="card" style={{ padding: 0 }}>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{t("employee")}</th>
                <th>{t("counter")}</th>
                <th>{t("period")}</th>
                <th className="num">{t("amount")}</th>
                <th className="hide-mobile">{t("comment")}</th>
                <th>{t("status")}</th>
                {status === "pending" && mayApprove && <th />}
              </tr>
            </thead>
            <tbody>
              {q.data.map((r) => (
                <tr key={r.id}>
                  <td>{r.employeeName}</td>
                  <td>{cat.counter(r.counterType, r.counterType)}</td>
                  <td>{period(r)}</td>
                  <td className="num">{amount(r.amount, r.unit)}</td>
                  <td className="hide-mobile">{r.comment || "—"}</td>
                  <td>
                    <StatusChips r={r} />
                    {r.decidedBy && <div className="caption">{t("decidedBy", { name: r.decidedBy })}</div>}
                    {r.decisionNote && <div className="caption">{r.decisionNote}</div>}
                  </td>
                  {status === "pending" && mayApprove && (
                    <td className="num">
                      {r.employeeId === ownId ? (
                        <span className="caption">{t("yourOwn")}</span>
                      ) : (
                        <div className="row" style={{ justifyContent: "flex-end", gap: 4 }}>
                          <button className="btn btn-secondary" onClick={() => setDeciding({ r, approve: false })}>
                            {t("refuse")}
                          </button>
                          <button className="btn btn-primary" onClick={() => setDeciding({ r, approve: true })}>
                            {t("approve")}
                          </button>
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {deciding && (
        <NoteDialog
          title={t(deciding.approve ? "approveTitle" : "refuseTitle", { name: deciding.r.employeeName })}
          text={`${cat.counter(deciding.r.counterType, deciding.r.counterType)} · ${period(deciding.r)} · ${amount(deciding.r.amount, deciding.r.unit)}`}
          warning={deciding.approve && deciding.r.belowZero ? <StatusChips r={deciding.r} /> : undefined}
          label={t("note")}
          hint={t("noteHint")}
          submit={t(deciding.approve ? "approve" : "refuse")}
          onClose={() => setDeciding(null)}
          onSubmit={(note) => api.post(`/api/leave/requests/${deciding.r.id}/${deciding.approve ? "approve" : "refuse"}`, { note })}
        />
      )}
    </>
  );
}

function NoteDialog({
  title,
  text,
  warning,
  label,
  hint,
  submit,
  onClose,
  onSubmit,
}: {
  title: string;
  text: string;
  warning?: ReactNode;
  label: string;
  hint?: string;
  submit: string;
  onClose: () => void;
  onSubmit: (note: string) => Promise<unknown>;
}) {
  const c = useT(common);
  const queryClient = useQueryClient();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      await onSubmit(note);
      await queryClient.invalidateQueries({ queryKey: ["leave"] });
      await queryClient.invalidateQueries({ queryKey: ["timesheet"] });
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Dialog
      title={title}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            {c("cancel")}
          </button>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={run}>
            {submit}
          </button>
        </>
      }
    >
      {error && <Alert kind="error">{error}</Alert>}
      <p>{text}</p>
      {warning}
      <Field label={label} htmlFor="note-text" hint={hint}>
        <textarea id="note-text" className="input" rows={2} maxLength={LEAVE_LIMITS.commentLength} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </Dialog>
  );
}
