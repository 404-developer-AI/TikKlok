import { defineMessages, type SetupStatusResponse } from "@tikklok/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Alert, BrandMark, Field } from "../components/ui";
import { useT } from "../i18n";
import { api, errorMessage } from "../lib/api";

const messages = defineMessages({
  en: {
    brand: "TikKlok setup",
    intro: "Create the first administrator. This is a local account with a password. Afterwards you connect Microsoft Entra ID and everyone else signs in with their work account.",
    mismatch: "The two passwords are not the same.",
    token: "Setup token",
    tokenHint: "Shown at the end of the install. On the server:",
    organization: "Organization name",
    organizationPlaceholder: "Example Company",
    publicUrl: "Public URL",
    publicUrlHint: "The address employees open. Used for the Microsoft sign-in redirect.",
    name: "Your name",
    email: "E-mail",
    password: "Password",
    passwordHint: "At least 12 characters.",
    repeat: "Repeat password",
    creating: "Creating…",
    create: "Create administrator",
  },
  nl: {
    brand: "TikKlok installatie",
    intro: "Maak de eerste beheerder aan. Dit is een lokaal account met een wachtwoord. Daarna koppel je Microsoft Entra ID en meldt iedereen anders zich aan met zijn werkaccount.",
    mismatch: "De twee wachtwoorden zijn niet hetzelfde.",
    token: "Installatietoken",
    tokenHint: "Getoond op het einde van de installatie. Op de server:",
    organization: "Naam van de organisatie",
    organizationPlaceholder: "Voorbeeldbedrijf",
    publicUrl: "Publieke URL",
    publicUrlHint: "Het adres dat werknemers openen. Wordt gebruikt voor de terugkeer na aanmelden met Microsoft.",
    name: "Je naam",
    email: "E-mail",
    password: "Wachtwoord",
    passwordHint: "Minstens 12 tekens.",
    repeat: "Herhaal wachtwoord",
    creating: "Aanmaken…",
    create: "Beheerder aanmaken",
  },
});

/** First run: create the first local admin. After this, sign-in moves to Entra ID. */
export function SetupPage() {
  const t = useT(messages);
  const queryClient = useQueryClient();
  const status = useQuery({ queryKey: ["setup-status"], queryFn: () => api.get<SetupStatusResponse>("/api/setup/status") });
  const [form, setForm] = useState({
    token: "",
    organizationName: "",
    publicUrl: window.location.origin,
    displayName: "",
    email: "",
    password: "",
    confirm: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (form.password !== form.confirm) return setError(t("mismatch"));
    setBusy(true);
    try {
      const { confirm: _confirm, ...body } = form;
      await api.post("/api/setup", body);
      await queryClient.invalidateQueries();
      window.location.assign("/admin/settings");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <form className="auth-card" onSubmit={submit} style={{ maxWidth: 520 }}>
        <div className="brand">
          <BrandMark />
          <span>{t("brand")}</span>
        </div>
        <p className="muted">{t("intro")}</p>
        {error && <Alert kind="error">{error}</Alert>}

        {status.data?.tokenRequired && (
          <Field label={t("token")} htmlFor="token" hint={<>{t("tokenHint")} <code>sudo tikklok setup-token</code></>}>
            <input id="token" className="input" value={form.token} onChange={set("token")} required autoComplete="off" />
          </Field>
        )}
        <Field label={t("organization")} htmlFor="org">
          <input id="org" className="input" value={form.organizationName} onChange={set("organizationName")} required placeholder={t("organizationPlaceholder")} />
        </Field>
        <Field label={t("publicUrl")} htmlFor="url" hint={t("publicUrlHint")}>
          <input id="url" className="input" value={form.publicUrl} onChange={set("publicUrl")} required type="url" />
        </Field>
        <div className="grid-2">
          <Field label={t("name")} htmlFor="name">
            <input id="name" className="input" value={form.displayName} onChange={set("displayName")} required autoComplete="name" />
          </Field>
          <Field label={t("email")} htmlFor="email">
            <input id="email" className="input" type="email" value={form.email} onChange={set("email")} required autoComplete="username" />
          </Field>
          <Field label={t("password")} htmlFor="pw" hint={t("passwordHint")}>
            <input id="pw" className="input" type="password" value={form.password} onChange={set("password")} required minLength={12} autoComplete="new-password" />
          </Field>
          <Field label={t("repeat")} htmlFor="pw2">
            <input id="pw2" className="input" type="password" value={form.confirm} onChange={set("confirm")} required autoComplete="new-password" />
          </Field>
        </div>
        <button className="btn btn-primary btn-block" disabled={busy}>
          {busy ? t("creating") : t("create")}
        </button>
      </form>
    </div>
  );
}
