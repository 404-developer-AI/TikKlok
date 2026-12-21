import type { ProvidersResponse } from "@tikklok/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { Alert, BrandMark, Field, Icon } from "../components/ui";
import { api, errorMessage } from "../lib/api";

const ERRORS: Record<string, string> = {
  entra_off: "Microsoft sign-in is not set up yet. Ask your administrator.",
  entra_denied: "Microsoft sign-in was cancelled.",
  entra_expired: "The sign-in took too long. Try again.",
  entra_failed: "Microsoft sign-in did not complete. Try again; if it keeps failing, ask your administrator to check the settings.",
  wrong_tenant: "This Microsoft account belongs to another organization.",
  domain_not_allowed: "This e-mail domain is not allowed to sign in.",
  not_registered: "Your account has not been added to TikKlok. Ask HR or your administrator to import you.",
  inactive: "Your account is turned off. Contact your administrator.",
};

export function LoginPage({ providers }: { providers: ProvidersResponse }) {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(() => {
    const code = params.get("error");
    return code ? (ERRORS[code] ?? "Sign-in failed. Try again.") : null;
  });
  const [busy, setBusy] = useState(false);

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
        <h4>Sign in</h4>
        {error && <Alert kind="error">{error}</Alert>}

        {providers.entra && (
          <a className="btn btn-primary btn-block" href="/api/auth/entra/start">
            <Icon name="login" />
            Sign in with Microsoft
          </a>
        )}

        {providers.entra && providers.local && <div className="divider">or with a password</div>}

        {providers.local && (
          <form onSubmit={submit}>
            <Field label="E-mail" htmlFor="email">
              <input id="email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" />
            </Field>
            <Field label="Password" htmlFor="password">
              <input id="password" className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
            </Field>
            <button className={`btn btn-block ${providers.entra ? "btn-secondary" : "btn-primary"}`} disabled={busy}>
              {busy ? "Signing in…" : "Sign in"}
            </button>
          </form>
        )}

        {!providers.entra && !providers.local && (
          <Alert kind="warning">No sign-in method is turned on. An administrator can turn password sign-in back on with <code>sudo tikklok enable-local-login</code>.</Alert>
        )}
      </div>
    </div>
  );
}
