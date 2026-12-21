import { defineMessages, type MeResponse } from "@tikklok/shared";
import { Link } from "react-router";
import { HolidaySyncCard } from "../components/HolidaySyncCard";
import { LeaveCounters, hasBalance, useMyLeave } from "../components/LeaveCounters";
import { Alert, Icon, PageHeader } from "../components/ui";
import { useCatalog } from "../i18n/catalog";
import { leaveMessages, useLeaveAmount } from "../i18n/leave";
import { useT } from "../i18n";
import { can } from "../lib/auth";
import { useFormat } from "../lib/format";

const messages = defineMessages({
  en: {
    welcome: "Welcome, {name}",
    openLeave: "Open leave",
    requestLeave: "Request leave",
    openRequests: "Waiting for a decision",
    localAdminBefore: "You are signed in with the local administrator account. Connect Microsoft Entra ID in",
    settings: "Settings",
    localAdminAfter: "so everyone signs in with their work account.",
    adminTitle: "Administration",
    adminText: "Manage who has access and what they may do.",
    openUsers: "Open users",
  },
  nl: {
    welcome: "Welkom, {name}",
    openLeave: "Verlof openen",
    requestLeave: "Verlof aanvragen",
    openRequests: "Wacht op een beslissing",
    localAdminBefore: "Je bent aangemeld met het lokale beheerdersaccount. Koppel Microsoft Entra ID in",
    settings: "Instellingen",
    localAdminAfter: "zodat iedereen zich aanmeldt met zijn werkaccount.",
    adminTitle: "Beheer",
    adminText: "Beheer wie toegang heeft en wat ze mogen doen.",
    openUsers: "Gebruikers openen",
  },
});

export function HomePage({ me }: { me: MeResponse }) {
  const t = useT(messages);
  const firstName = me.user.displayName.split(" ")[0] ?? "";
  return (
    <>
      <PageHeader title={t("welcome", { name: firstName })} subtitle={me.organizationName} />
      {can(me, "leave.request") && <LeaveCard />}
      {can(me, "employees.calendar.holidays") && <HolidaySyncCard />}
      {me.isAdmin && me.user.authMethod === "local" && (
        <Alert kind="info">
          {t("localAdminBefore")} <Link to="/admin/settings">{t("settings")}</Link> {t("localAdminAfter")}
        </Alert>
      )}
      {can(me, "users.view") && (
        <div className="card">
          <h4>{t("adminTitle")}</h4>
          <p className="muted">{t("adminText")}</p>
          <Link className="btn btn-secondary" to="/admin/users">
            {t("openUsers")}
          </Link>
        </div>
      )}
    </>
  );
}

/** Your counters (only those with a balance) and the requests still waiting for a decision. */
function LeaveCard() {
  const t = useT(messages);
  const l = useT(leaveMessages);
  const cat = useCatalog();
  const f = useFormat();
  const amount = useLeaveAmount();
  const q = useMyLeave();
  if (!q.data?.employeeId) return null;
  const waiting = q.data.requests.filter((r) => r.status === "pending");
  return (
    <div className="card">
      <div className="card-header">
        <h4 style={{ margin: 0 }}>
          {l("countersTitle")} {q.data.year}
        </h4>
        <Link className="btn btn-secondary" to="/leave">
          <Icon name="beach_access" />
          {t("openLeave")}
        </Link>
      </div>
      <LeaveCounters counters={q.data.counters} />
      {/* Next year only once something is on it, so the home page stays calm. */}
      {hasBalance(q.data.next.counters) && (
        <>
          <h5 style={{ marginTop: 16 }}>
            {l("countersTitle")} {q.data.next.year}
          </h5>
          <LeaveCounters counters={q.data.next.counters} />
        </>
      )}
      {waiting.length > 0 && (
        <>
          <h5 style={{ marginTop: 16 }}>{t("openRequests")}</h5>
          <div className="chips">
            {waiting.map((r) => (
              <span key={r.id} className="chip chip-warning">
                {r.kind === "cancel" ? `${l("kindCancel")}: ` : ""}
                {cat.counter(r.counterType, r.counterType)} · {r.from === r.to ? f.date(r.from) : `${f.date(r.from)} – ${f.date(r.to)}`} · {amount(r.amount, r.unit)}
              </span>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
