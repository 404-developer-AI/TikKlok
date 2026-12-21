import { defineMessages, type MeResponse } from "@tikklok/shared";
import { Link } from "react-router";
import { Alert, PageHeader } from "../components/ui";
import { useT } from "../i18n";
import { can } from "../lib/auth";

const messages = defineMessages({
  en: {
    welcome: "Welcome, {name}",
    clockTitle: "Time clock and leave",
    clockText: "Clocking in and out and requesting leave arrive in a later version. This page will show your status for today and your open requests.",
    localAdminBefore: "You are signed in with the local administrator account. Connect Microsoft Entra ID in",
    settings: "Settings",
    localAdminAfter: "so everyone signs in with their work account.",
    adminTitle: "Administration",
    adminText: "Manage who has access and what they may do.",
    openUsers: "Open users",
  },
  nl: {
    welcome: "Welkom, {name}",
    clockTitle: "Tijdsregistratie en verlof",
    clockText: "In- en uitklokken en verlof aanvragen komen in een latere versie. Deze pagina toont dan je status van vandaag en je openstaande aanvragen.",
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
      <div className="card">
        <h4>{t("clockTitle")}</h4>
        <p className="muted">{t("clockText")}</p>
      </div>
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
