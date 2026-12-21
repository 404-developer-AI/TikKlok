import { UI_LANGUAGES, defineMessages, type MeResponse, type UiLanguage } from "@tikklok/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Alert, Field, PageHeader, initials } from "../components/ui";
import { useT } from "../i18n";
import { api, errorMessage } from "../lib/api";

const messages = defineMessages({
  en: {
    title: "Your profile",
    subtitle: "Your account and how TikKlok looks for you.",
    signIn: "Signs in with",
    signInLocal: "Local account (password)",
    signInEntra: "Microsoft account",
    preferences: "Preferences",
    language: "Language",
    languageHint: "The language of every screen. TikKlok remembers it for your account.",
    about: "About TikKlok",
    version: "Installed version",
    versionUnknown: "Unknown",
  },
  nl: {
    title: "Je profiel",
    subtitle: "Je account en hoe TikKlok er voor jou uitziet.",
    signIn: "Meldt aan met",
    signInLocal: "Lokaal account (wachtwoord)",
    signInEntra: "Microsoft-account",
    preferences: "Voorkeuren",
    language: "Taal",
    languageHint: "De taal van elk scherm. TikKlok onthoudt ze voor je account.",
    about: "Over TikKlok",
    version: "Geïnstalleerde versie",
    versionUnknown: "Onbekend",
  },
});

export function ProfilePage({ me }: { me: MeResponse }) {
  const t = useT(messages);
  const queryClient = useQueryClient();
  const health = useQuery({ queryKey: ["health"], queryFn: () => api.get<{ status: string; version: string }>("/api/health") });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function changeLanguage(language: UiLanguage) {
    setBusy(true);
    setError(null);
    try {
      await api.put("/api/auth/me/language", { language });
      queryClient.setQueryData<MeResponse | null>(["me"], (old) => (old ? { ...old, user: { ...old.user, language } } : old));
      // Lists with translated server text (for example validation) are fetched again in the new language.
      await queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "me" });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <div className="card">
        <div className="row" style={{ marginBottom: 16, flexWrap: "nowrap" }}>
          <span className="avatar avatar-lg">{initials(me.user.displayName)}</span>
          <div style={{ minWidth: 0 }}>
            <h4 style={{ marginBottom: 2 }}>{me.user.displayName}</h4>
            <div className="muted" style={{ overflowWrap: "anywhere" }}>
              {me.user.email}
            </div>
          </div>
        </div>
        <dl className="facts">
          <dt>{t("signIn")}</dt>
          <dd>{me.user.authMethod === "entra" ? t("signInEntra") : t("signInLocal")}</dd>
        </dl>
      </div>

      <div className="card">
        <h5>{t("preferences")}</h5>
        {error && <Alert kind="error">{error}</Alert>}
        <Field label={t("language")} htmlFor="p-language" hint={t("languageHint")}>
          <select
            id="p-language"
            className="input"
            style={{ maxWidth: 280 }}
            value={me.user.language}
            disabled={busy}
            onChange={(e) => void changeLanguage(e.target.value as UiLanguage)}
          >
            {UI_LANGUAGES.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <div className="card">
        <h5>{t("about")}</h5>
        <dl className="facts">
          <dt>{t("version")}</dt>
          <dd>{health.data?.version ? `v${health.data.version}` : t("versionUnknown")}</dd>
        </dl>
      </div>
    </>
  );
}
