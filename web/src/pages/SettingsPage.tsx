import type { AuthSettingsResponse, RoleDto } from "@tikklok/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { Alert, Field, Loading, PageHeader } from "../components/ui";
import { api, errorMessage } from "../lib/api";

type Form = Omit<AuthSettingsResponse, "redirectUri" | "entra"> & {
  entra: Omit<AuthSettingsResponse["entra"], "clientSecretSet"> & { clientSecret: string };
  domainsText: string;
};

export function SettingsPage() {
  const queryClient = useQueryClient();
  const settings = useQuery({ queryKey: ["settings"], queryFn: () => api.get<AuthSettingsResponse>("/api/admin/settings") });
  const roles = useQuery({ queryKey: ["roles"], queryFn: () => api.get<RoleDto[]>("/api/admin/roles") });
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
      setMessage({ kind: "ok", text: "Settings saved." });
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
    <form onSubmit={save}>
      <PageHeader
        title="Settings"
        subtitle="Stored in the database. Secrets are encrypted with the server key."
        actions={
          <button className="btn btn-primary" disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </button>
        }
      />
      {message && <Alert kind={message.kind}>{message.text}</Alert>}

      <div className="card">
        <h4>Organization</h4>
        <div className="grid-2">
          <Field label="Organization name" htmlFor="org">
            <input id="org" className="input" value={form.organizationName} onChange={(e) => setForm({ ...form, organizationName: e.target.value })} required />
          </Field>
          <Field label="Public URL" htmlFor="url" hint="The HTTPS address on the Sophos web server.">
            <input id="url" className="input" type="url" value={form.publicUrl} onChange={(e) => setForm({ ...form, publicUrl: e.target.value })} required />
          </Field>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h4>Microsoft Entra ID</h4>
            <div className="muted">Employees sign in with their work account.</div>
          </div>
          <span className={`chip ${data.entra.enabled ? "chip-ok" : "chip-muted"}`}>{data.entra.enabled ? "On" : "Off"}</span>
        </div>

        <Alert kind="info">
          In the Entra admin center, register an app (single tenant, platform <b>Web</b>) with this redirect URI, and create a
          client secret:
          <pre className="code" style={{ margin: "8px 0 0" }}>{redirectUri}</pre>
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
          hint={data.entra.clientSecretSet ? "A secret is stored. Leave empty to keep it; enter a new one to replace it." : "The secret value (not the secret ID)."}
        >
          <input id="secret" className="input" type="password" autoComplete="off" value={form.entra.clientSecret} onChange={(e) => setEntra({ clientSecret: e.target.value })} placeholder={data.entra.clientSecretSet ? "••••••••" : ""} />
        </Field>
        <div className="row" style={{ marginBottom: 14 }}>
          <button type="button" className="btn btn-secondary" onClick={runTest}>
            Test connection
          </button>
          {test && <span className={`chip ${test.ok ? "chip-ok" : ""}`} style={test.ok ? undefined : { background: "var(--color-error-bg)", color: "#991b1b" }}>{test.ok ? "Connected" : "Failed"}</span>}
        </div>
        {test && <Alert kind={test.ok ? "ok" : "error"}>{test.message}</Alert>}

        <label className="check-row">
          <input type="checkbox" className="checkbox" checked={form.entra.autoProvision} onChange={(e) => setEntra({ autoProvision: e.target.checked })} />
          <div>
            <div>Create users on first sign-in</div>
            <div className="desc">When off, an administrator adds each user first (matched on e-mail address).</div>
          </div>
        </label>
        <div className="grid-2">
          <Field label="Role for new users" htmlFor="role">
            <select id="role" className="input" value={form.entra.defaultRoleId ?? ""} onChange={(e) => setEntra({ defaultRoleId: e.target.value || null })}>
              <option value="">No role</option>
              {roles.data
                ?.filter((r) => r.builtInKey !== "admin")
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Allowed e-mail domains" htmlFor="domains" hint="Optional, comma-separated. Empty allows every account in the tenant.">
            <input id="domains" className="input" value={form.domainsText} onChange={(e) => setForm({ ...form, domainsText: e.target.value })} placeholder="example.com" />
          </Field>
        </div>
        <label className="check-row">
          <input type="checkbox" className="checkbox" checked={form.entra.enabled} onChange={(e) => setEntra({ enabled: e.target.checked })} />
          <div>
            <div>Turn on Microsoft sign-in</div>
            <div className="desc">Shows "Sign in with Microsoft" on the sign-in page.</div>
          </div>
        </label>
      </div>

      <div className="card">
        <h4>Password sign-in</h4>
        <p className="muted">
          For the local administrator account. Turn it off once Microsoft sign-in works. If you are ever locked out, run{" "}
          <code>sudo tikklok enable-local-login</code> on the server.
        </p>
        <label className="check-row">
          <input
            type="checkbox"
            className="checkbox"
            checked={form.localLoginEnabled}
            onChange={(e) => setForm({ ...form, localLoginEnabled: e.target.checked })}
          />
          <div>Allow sign-in with e-mail and password</div>
        </label>
      </div>
    </form>
  );
}
