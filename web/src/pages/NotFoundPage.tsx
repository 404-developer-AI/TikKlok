import { defineMessages } from "@tikklok/shared";
import { Link } from "react-router";
import { useT } from "../i18n";

const messages = defineMessages({
  en: {
    title: "Page not found",
    text: "This page does not exist, or you do not have access to it.",
    home: "Go to Home",
  },
  nl: {
    title: "Pagina niet gevonden",
    text: "Deze pagina bestaat niet, of je hebt er geen toegang toe.",
    home: "Naar Start",
  },
});

export function NotFoundPage() {
  const t = useT(messages);
  return (
    <div className="center-screen">
      <div style={{ textAlign: "center" }}>
        <h4>{t("title")}</h4>
        <p className="muted">{t("text")}</p>
        <Link to="/">{t("home")}</Link>
      </div>
    </div>
  );
}
