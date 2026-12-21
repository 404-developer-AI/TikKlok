import { defineMessages, type ProvidersResponse } from "@tikklok/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { Alert, BrandMark, Field, Icon } from "../components/ui";
import { useT } from "../i18n";
import { api, errorMessage } from "../lib/api";

const messages = defineMessages({
  en: {
    entra_off: "Microsoft sign-in is not set up yet. Ask your administrator.",
    entra_denied: "Microsoft sign-in was cancelled.",
    entra_expired: "The sign-in took too long. Try again.",
    entra_failed: "Microsoft sign-in did not complete. Try again; if it keeps failing, ask your administrator to check the settings.",
    wrong_tenant: "This Microsoft account belongs to another organization.",
    domain_not_allowed: "This e-mail domain is not allowed to sign in.",
    not_registered: "Your account has not been added to TikKlok. Ask HR or your administrator to import you.",
    inactive: "Your account is turned off. Contact your administrator.",
    failed: "Sign-in failed. Try again.",
    title: "Sign in",
    microsoft: "Sign in with Microsoft",
    orPassword: "or with a password",
    email: "E-mail",
    password: "Password",
    signingIn: "Signing in…",
    signIn: "Sign in",
    noMethod: "No sign-in method is turned on. An administrator can turn password sign-in back on with",
  },
  nl: {
    entra_off: "Aanmelden met Microsoft is nog niet ingesteld. Vraag het aan je beheerder.",
    entra_denied: "Aanmelden met Microsoft werd geannuleerd.",
    entra_expired: "Het aanmelden duurde te lang. Probeer opnieuw.",
    entra_failed: "Aanmelden met Microsoft is niet gelukt. Probeer opnieuw; lukt het blijvend niet, vraag dan je beheerder de instellingen na te kijken.",
    wrong_tenant: "Dit Microsoft-account hoort bij een andere organisatie.",
    domain_not_allowed: "Dit e-maildomein mag niet aanmelden.",
    not_registered: "Je account is niet toegevoegd aan TikKlok. Vraag HR of je beheerder om je te importeren.",
    inactive: "Je account staat uit. Neem contact op met je beheerder.",
    failed: "Aanmelden is mislukt. Probeer opnieuw.",
    title: "Aanmelden",
    microsoft: "Aanmelden met Microsoft",
    orPassword: "of met een wachtwoord",
    email: "E-mail",
    password: "Wachtwoord",
    signingIn: "Aanmelden…",
    signIn: "Aanmelden",
    noMethod: "Er is geen aanmeldmethode ingeschakeld. Een beheerder kan aanmelden met een wachtwoord opnieuw inschakelen met",
  },
});

const ERROR_CODES = [
  "entra_off",
  "entra_denied",
  "entra_expired",
  "entra_failed",
  "wrong_tenant",
  "domain_not_allowed",
  "not_registered",
  "inactive",
] as const;

export function LoginPage({ providers }: { providers: ProvidersResponse }) {
  const t = useT(messages);
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const code = params.get("error");
  const [error, setError] = useState<string | null>(null);
  // Computed on render, so the text follows the language.
  const linkError = code ? t(ERROR_CODES.find((x) => x === code) ?? "failed") : null;
  const [busy, setBusy] = useState(false);
  const shownError = error ?? (busy ? null : linkError);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post("/api/auth/login", { email, password });
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      navigate("/", { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="brand">
          <BrandMark />
          <span>{providers.organizationName || "TikKlok"}</span>
        </div>
        <h4>{t("title")}</h4>
        {shownError && <Alert kind="error">{shownError}</Alert>}

        {providers.entra && (
          <a className="btn btn-primary btn-block" href="/api/auth/entra/start">
            <Icon name="login" />
            {t("microsoft")}
          </a>
        )}

        {providers.entra && providers.local && <div className="divider">{t("orPassword")}</div>}

        {providers.local && (
          <form onSubmit={submit}>
            <Field label={t("email")} htmlFor="email">
              <input id="email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" />
            </Field>
            <Field label={t("password")} htmlFor="password">
              <input id="password" className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
            </Field>
            <button className={`btn btn-block ${providers.entra ? "btn-secondary" : "btn-primary"}`} disabled={busy}>
              {busy ? t("signingIn") : t("signIn")}
            </button>
          </form>
        )}

        {!providers.entra && !providers.local && (
          <Alert kind="warning">{t("noMethod")} <code>sudo tikklok enable-local-login</code>.</Alert>
        )}
      </div>
    </div>
  );
}
