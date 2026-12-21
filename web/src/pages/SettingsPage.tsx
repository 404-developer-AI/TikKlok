import { defineMessages, type AuthSettingsResponse } from "@tikklok/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { LeaveMailSettingsCard } from "../components/LeaveMailSettings";
import { PayrollSettingsCard } from "../components/PayrollSettings";
import { Alert, Field, Loading, PageHeader } from "../components/ui";
import { useT } from "../i18n";
import { common } from "../i18n/common";
import { api, errorMessage } from "../lib/api";

const messages = defineMessages({
  en: {
    saved: "Settings saved.",
    title: "Settings",
    subtitle: "Stored in the database. Secrets are encrypted with the server key.",
    organization: "Organization",
    organizationName: "Organization name",
    publicUrl: "Public URL",
    publicUrlHint: "The HTTPS address on the Sophos web server.",
    entraSubtitle: "Employees sign in with their work account.",
    on: "On",
    registerBefore: "In the Entra admin center, register an app (single tenant, platform",
    registerAfter: ") with this redirect URI, and create a client secret:",
    importBefore: "To import employees, also add the Microsoft Graph",
    application: "application",
    importMiddle: "permission",
    importClick: "and click",
    importAfter: ". Only imported people can sign in.",
    secretStored: "A secret is stored. Leave empty to keep it; enter a new one to replace it.",
    secretValue: "The secret value (not the secret ID).",
    test: "Test connection",
    connected: "Connected",
    failed: "Failed",
    domains: "Allowed e-mail domains",
    domainsHint: "Optional, comma-separated. Empty allows every account in the tenant.",
    entraOn: "Turn on Microsoft sign-in",
    entraOnHint: "Shows \"Sign in with Microsoft\" on the sign-in page.",
    passwordTitle: "Password sign-in",
    passwordText: "For the local administrator account. Turn it off once Microsoft sign-in works. If you are ever locked out, run",
    passwordTextAfter: "on the server.",
    passwordAllow: "Allow sign-in with e-mail and password",
  },
  nl: {
    saved: "Instellingen opgeslagen.",
    title: "Instellingen",
    subtitle: "Bewaard in de database. Geheimen worden versleuteld met de sleutel van de server.",
    organization: "Organisatie",
    organizationName: "Naam van de organisatie",
    publicUrl: "Publieke URL",
    publicUrlHint: "Het HTTPS-adres op de Sophos-webserver.",
    entraSubtitle: "Werknemers melden zich aan met hun werkaccount.",
    on: "Aan",
    registerBefore: "Registreer in het Entra-beheercentrum een app (single tenant, platform",
    registerAfter: ") met deze redirect URI, en maak een client secret aan:",
    importBefore: "Om werknemers te importeren voeg je ook de Microsoft Graph-permissie van het type",
    application: "application",
    importMiddle: "toe:",
    importClick: "en klik op",
    importAfter: ". Alleen geïmporteerde mensen kunnen zich aanmelden.",
    secretStored: "Er is een secret bewaard. Laat leeg om het te houden; vul een nieuw in om het te vervangen.",
    secretValue: "De waarde van het secret (niet de secret ID).",
    test: "Verbinding testen",
    connected: "Verbonden",
    failed: "Mislukt",
    domains: "Toegestane e-maildomeinen",
    domainsHint: "Optioneel, gescheiden door komma's. Leeg laat elk account in de tenant toe.",
    entraOn: "Aanmelden met Microsoft inschakelen",
    entraOnHint: "Toont \"Aanmelden met Microsoft\" op de aanmeldpagina.",
    passwordTitle: "Aanmelden met wachtwoord",
    passwordText: "Voor het lokale beheerdersaccount. Zet het uit zodra aanmelden met Microsoft werkt. Raak je ooit buitengesloten, voer dan",
    passwordTextAfter: "uit op de server.",
    passwordAllow: "Aanmelden met e-mail en wachtwoord toestaan",
  },
});

type Form = Omit<AuthSettingsResponse, "redirectUri" | "entra"> & {
  entra: Omit<AuthSettingsResponse["entra"], "clientSecretSet"> & { clientSecret: string };
  domainsText: string;
};

export function SettingsPage() {
  const t = useT(messages);
  const c = useT(common);
  const queryClient = useQueryClient();
  const settings = useQuery({ queryKey: ["settings"], queryFn: () => api.get<AuthSettingsResponse>("/api/admin/settings") });
  const [form, setForm] = useState<Form | null>(null);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [test, setTest] = useState<{ ok: boolean; message: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!settings.data) return;
    const { clientSecretSet: _s, ...entra } = settings.data.entra;
    setForm({
      publicUrl: settings.data.publicUrl,
      organizationName: settings.data.organizationName,
      localLoginEnabled: settings.data.localLoginEnabled,
      entra: { ...entra, clientSecret: "" },
      domainsText: entra.allowedDomains.join(", "),
    });
  }, [settings.data]);

  if (settings.isLoading || !form) return settings.error ? <Alert kind="error">{errorMessage(settings.error)}</Alert> : <Loading />;
  const data = settings.data!;
  const redirectUri = `${form.publicUrl.replace(/\/+$/, "")}/api/auth/entra/callback`;
  const setEntra = (patch: Partial<Form["entra"]>) => setForm({ ...form, entra: { ...form.entra, ...patch } });

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    setBusy(true);
    setMessage(null);
    try {
      const { domainsText, ...rest } = form;
      await api.put("/api/admin/settings", {
        ...rest,
        entra: {
          ...rest.entra,
          allowedDomains: domainsText
            .split(/[,\s]+/)
            .map((d) => d.trim())
            .filter(Boolean),
        },
      });
      setMessage({ kind: "ok", text: t("saved") });
      await queryClient.invalidateQueries({ queryKey: ["settings"] });
      await queryClient.invalidateQueries({ queryKey: ["providers"] });
      await queryClient.invalidateQueries({ queryKey: ["me"] });
    } catch (err) {
      setMessage({ kind: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  async function runTest() {
    if (!form) return;
    setTest(null);
    try {
      setTest(
        await api.post<{ ok: boolean; message: string }>("/api/admin/settings/test-entra", {
          tenantId: form.entra.tenantId,
          clientId: form.entra.clientId,
          clientSecret: form.entra.clientSecret,
        }),
      );
    } catch (err) {
      setTest({ ok: false, message: errorMessage(err) });
    }
  }

  return (
    <>
    <form onSubmit={save}>
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        actions={
          <button className="btn btn-primary" disabled={busy}>
            {busy ? c("saving") : c("save")}
          </button>
        }
      />
      {message && <Alert kind={message.kind}>{message.text}</Alert>}

      <div className="card">
        <h4>{t("organization")}</h4>
        <div className="grid-2">
          <Field label={t("organizationName")} htmlFor="org">
            <input id="org" className="input" value={form.organizationName} onChange={(e) => setForm({ ...form, organizationName: e.target.value })} required />
          </Field>
          <Field label={t("publicUrl")} htmlFor="url" hint={t("publicUrlHint")}>
            <input id="url" className="input" type="url" value={form.publicUrl} onChange={(e) => setForm({ ...form, publicUrl: e.target.value })} required />
          </Field>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h4>Microsoft Entra ID</h4>
            <div className="muted">{t("entraSubtitle")}</div>
          </div>
          <span className={`chip ${data.entra.enabled ? "chip-ok" : "chip-muted"}`}>{data.entra.enabled ? t("on") : c("off")}</span>
        </div>

        <Alert kind="info">
          {t("registerBefore")} <b>Web</b>
          {t("registerAfter")}
          <pre className="code" style={{ margin: "8px 0 0" }}>{redirectUri}</pre>
          {t("importBefore")} <b>{t("application")}</b> {t("importMiddle")} <code>User.Read.All</code> {t("importClick")}{" "}
          <b>Grant admin consent</b>
          {t("importAfter")}
        </Alert>

        <div className="grid-2">
          <Field label="Directory (tenant) ID" htmlFor="tenant">
            <input id="tenant" className="input" value={form.entra.tenantId} onChange={(e) => setEntra({ tenantId: e.target.value })} placeholder="00000000-0000-0000-0000-000000000000" />
          </Field>
          <Field label="Application (client) ID" htmlFor="client">
            <input id="client" className="input" value={form.entra.clientId} onChange={(e) => setEntra({ clientId: e.target.value })} placeholder="00000000-0000-0000-0000-000000000000" />
          </Field>
        </div>
        <Field
          label="Client secret"
          htmlFor="secret"
          hint={data.entra.clientSecretSet ? t("secretStored") : t("secretValue")}
        >
          <input id="secret" className="input" type="password" autoComplete="off" value={form.entra.clientSecret} onChange={(e) => setEntra({ clientSecret: e.target.value })} placeholder={data.entra.clientSecretSet ? "••••••••" : ""} />
        </Field>
        <div className="row" style={{ marginBottom: 14 }}>
          <button type="button" className="btn btn-secondary" onClick={runTest}>
            {t("test")}
          </button>
          {test && <span className={`chip ${test.ok ? "chip-ok" : ""}`} style={test.ok ? undefined : { background: "var(--color-error-bg)", color: "#991b1b" }}>{test.ok ? t("connected") : t("failed")}</span>}
        </div>
        {test && <Alert kind={test.ok ? "ok" : "error"}>{test.message}</Alert>}

        <div className="grid-2">
          <Field label={t("domains")} htmlFor="domains" hint={t("domainsHint")}>
            <input id="domains" className="input" value={form.domainsText} onChange={(e) => setForm({ ...form, domainsText: e.target.value })} placeholder="example.com" />
          </Field>
        </div>
        <label className="check-row">
          <input type="checkbox" className="checkbox" checked={form.entra.enabled} onChange={(e) => setEntra({ enabled: e.target.checked })} />
          <div>
            <div>{t("entraOn")}</div>
            <div className="desc">{t("entraOnHint")}</div>
          </div>
        </label>
      </div>

      <div className="card">
        <h4>{t("passwordTitle")}</h4>
        <p className="muted">
          {t("passwordText")} <code>sudo tikklok enable-local-login</code> {t("passwordTextAfter")}
        </p>
        <label className="check-row">
          <input
            type="checkbox"
            className="checkbox"
            checked={form.localLoginEnabled}
            onChange={(e) => setForm({ ...form, localLoginEnabled: e.target.checked })}
          />
          <div>{t("passwordAllow")}</div>
        </label>
      </div>
    </form>
    <LeaveMailSettingsCard />
    <PayrollSettingsCard />
    </>
  );
}
