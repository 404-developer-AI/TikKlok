import {
  DEFAULT_SCANNER_PATHS,
  IP_BLOCKING_LIMITS as L,
  defineMessages,
  type IpBlockingSettings,
  type IpProposalDto,
  type IpRuleDto,
  type IpRuleKind,
  type IpSignal,
  type MeResponse,
  type SecurityOverviewDto,
} from "@tikklok/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { Alert, Dialog, Field, Loading, PageHeader } from "../components/ui";
import { ApiError, api, errorMessage } from "../lib/api";
import { can } from "../lib/auth";
import { useFormat } from "../lib/format";
import { useT } from "../i18n";
import { common } from "../i18n/common";

const messages = defineMessages({
  en: {
    title: "IP blocking",
    subtitle:
      "The server watches for scanners and abuse per IP address. It blocks on its own only for scanner probes from an address that never signed in, and only for a while. Everything else waits for your decision.",
    noProxy:
      "TRUST_PROXY is not set on the server, so every request may seem to come from the reverse proxy. Automatic blocks are off. Set TRUST_PROXY=<sophos-ip> in /etc/tikklok/tikklok.env and restart TikKlok.",
    off: "Detection is off. Addresses that are already blocked stay blocked.",
    yourIp: "Your IP address: {ip}. It can never be blocked from this screen.",
    proposals: "Suspicious addresses",
    proposalsHint: "Decide per address: block it for good, allow it, or dismiss the warning.",
    noProposals: "Nothing suspicious right now.",
    address: "Address",
    reasons: "Why",
    paths: "Asked for",
    lastSeen: "Last seen",
    firstSeen: "First seen",
    autoBlockedUntil: "Blocked until {when}",
    autoBlockLapsed: "Auto-block ended",
    knownLogin: "Has signed in before",
    block: "Block",
    allow: "Allow",
    dismiss: "Dismiss",
    rules: "Blocked and allowed addresses",
    rulesHint: "A blocked address gets an empty 403 for every request. An allowed address never gets a proposal.",
    noRules: "No addresses yet.",
    kind: "Rule",
    source: "Added by",
    reason: "Reason",
    expires: "Ends",
    permanent: "Never",
    hits: "Blocked requests",
    lastHit: "Last blocked",
    automatic: "Automatic",
    neverBlocked: "Never enforced",
    neverBlockedHint: "The server itself or the reverse proxy. Blocking it would block everyone, so this rule is ignored.",
    remove: "Remove",
    addTitle: "Add an address",
    ipLabel: "IP address",
    ipHint: "One IPv4 or IPv6 address.",
    reasonOptional: "Reason (optional)",
    settings: "Detection settings",
    settingsHint: "Counts are kept per address over the time window. Crossing a limit raises a proposal.",
    enabled: "Detect suspicious addresses",
    enabledHint: "Off: no new proposals or automatic blocks. Blocked addresses stay blocked.",
    windowMinutes: "Time window (minutes)",
    scannerThreshold: "Scanner requests before an automatic block",
    autoBlockHours: "Automatic block lasts (hours)",
    rateLimitThreshold: "Rejected for too many requests",
    csrfThreshold: "Rejected for a missing security header",
    failedLoginThreshold: "Failed sign-ins",
    scannerPaths: "Scanner paths",
    scannerPathsHint: "Comma-separated, * is any characters, upper and lower case are the same. Only paths TikKlok never serves.",
    resetPaths: "Use the default list",
    confirmKnownTitle: "Block an address that signed in before?",
    confirmKnownBody:
      "Someone signed in successfully from {ip}. It may be an office or a home connection, shared by several people. Blocking it locks all of them out.",
    confirmKnownAction: "Block anyway",
    confirmRemoveTitle: "Remove {ip}?",
    confirmRemoveBlock: "Requests from this address are let through again.",
    confirmRemoveAllow: "This address can get proposals again.",
  },
  nl: {
    title: "IP-blokkering",
    subtitle:
      "De server let per IP-adres op scanners en misbruik. Hij blokkeert zelf alleen scannerverzoeken van een adres dat nooit aanmeldde, en alleen tijdelijk. Al de rest wacht op jouw beslissing.",
    noProxy:
      "TRUST_PROXY is niet ingesteld op de server, dus elk verzoek lijkt mogelijk van de reverse proxy te komen. Automatische blokkeringen staan uit. Zet TRUST_PROXY=<sophos-ip> in /etc/tikklok/tikklok.env en herstart TikKlok.",
    off: "De detectie staat uit. Adressen die al geblokkeerd zijn, blijven geblokkeerd.",
    yourIp: "Je IP-adres: {ip}. Dat kan je hier nooit blokkeren.",
    proposals: "Verdachte adressen",
    proposalsHint: "Beslis per adres: definitief blokkeren, toelaten of de waarschuwing negeren.",
    noProposals: "Nu niets verdachts.",
    address: "Adres",
    reasons: "Waarom",
    paths: "Vroeg naar",
    lastSeen: "Laatst gezien",
    firstSeen: "Eerst gezien",
    autoBlockedUntil: "Geblokkeerd tot {when}",
    autoBlockLapsed: "Automatische blokkering afgelopen",
    knownLogin: "Heeft al aangemeld",
    block: "Blokkeren",
    allow: "Toelaten",
    dismiss: "Negeren",
    rules: "Geblokkeerde en toegelaten adressen",
    rulesHint: "Een geblokkeerd adres krijgt bij elk verzoek een lege 403. Een toegelaten adres krijgt nooit een voorstel.",
    noRules: "Nog geen adressen.",
    kind: "Regel",
    source: "Toegevoegd door",
    reason: "Reden",
    expires: "Eindigt",
    permanent: "Nooit",
    hits: "Geblokkeerde verzoeken",
    lastHit: "Laatst geblokkeerd",
    automatic: "Automatisch",
    neverBlocked: "Nooit toegepast",
    neverBlockedHint: "De server zelf of de reverse proxy. Blokkeren zou iedereen blokkeren, dus deze regel wordt genegeerd.",
    remove: "Verwijderen",
    addTitle: "Een adres toevoegen",
    ipLabel: "IP-adres",
    ipHint: "Eén IPv4- of IPv6-adres.",
    reasonOptional: "Reden (optioneel)",
    settings: "Detectie-instellingen",
    settingsHint: "Per adres wordt geteld binnen het tijdvenster. Wie een grens overschrijdt, krijgt een voorstel.",
    enabled: "Verdachte adressen detecteren",
    enabledHint: "Uit: geen nieuwe voorstellen of automatische blokkeringen. Geblokkeerde adressen blijven geblokkeerd.",
    windowMinutes: "Tijdvenster (minuten)",
    scannerThreshold: "Scannerverzoeken voor een automatische blokkering",
    autoBlockHours: "Automatische blokkering duurt (uren)",
    rateLimitThreshold: "Geweigerd wegens te veel verzoeken",
    csrfThreshold: "Geweigerd wegens een ontbrekende beveiligingsheader",
    failedLoginThreshold: "Mislukte aanmeldingen",
    scannerPaths: "Scannerpaden",
    scannerPathsHint: "Gescheiden door komma's, * is eender welke tekens, hoofd- en kleine letters zijn gelijk. Alleen paden die TikKlok nooit gebruikt.",
    resetPaths: "De standaardlijst gebruiken",
    confirmKnownTitle: "Een adres blokkeren dat al aanmeldde?",
    confirmKnownBody:
      "Vanaf {ip} heeft iemand succesvol aangemeld. Het kan een kantoor- of thuisverbinding zijn die meerdere mensen delen. Blokkeren sluit hen allemaal buiten.",
    confirmKnownAction: "Toch blokkeren",
    confirmRemoveTitle: "{ip} verwijderen?",
    confirmRemoveBlock: "Verzoeken van dit adres worden weer doorgelaten.",
    confirmRemoveAllow: "Dit adres kan weer voorstellen krijgen.",
  },
});

const signalMessages = defineMessages({
  en: {
    scanner_path: "Scanner paths",
    rate_limited: "Too many requests",
    csrf_rejected: "Missing security header",
    failed_login: "Failed sign-ins",
  } satisfies Record<IpSignal, string>,
  nl: {
    scanner_path: "Scannerpaden",
    rate_limited: "Te veel verzoeken",
    csrf_rejected: "Ontbrekende beveiligingsheader",
    failed_login: "Mislukte aanmeldingen",
  },
});

const kindMessages = defineMessages({
  en: { block: "Blocked", whitelist: "Allowed" } satisfies Record<IpRuleKind, string>,
  nl: { block: "Geblokkeerd", whitelist: "Toegelaten" },
});

/** A blocking action that the server may answer with 409 known_logins. */
type Pending = { ip: string; run: (confirm: boolean) => Promise<unknown> };

export function SecurityPage({ me }: { me: MeResponse }) {
  const t = useT(messages);
  const c = useT(common);
  const queryClient = useQueryClient();
  const canManage = can(me, "security.manage");
  const q = useQuery({
    queryKey: ["security"],
    queryFn: () => api.get<SecurityOverviewDto>("/api/security"),
    refetchInterval: 60_000,
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [knownLogin, setKnownLogin] = useState<Pending | null>(null);
  const [removing, setRemoving] = useState<IpRuleDto | null>(null);

  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["security"] }),
      queryClient.invalidateQueries({ queryKey: ["security-open-count"] }),
    ]);
  }

  /** Runs an action; a block of a known address first asks for confirmation. */
  async function act(run: (confirm: boolean) => Promise<unknown>, ip: string, confirm = false): Promise<boolean> {
    setError(null);
    setBusy(true);
    try {
      await run(confirm);
      await refresh();
      return true;
    } catch (err) {
      if (err instanceof ApiError && err.code === "known_logins" && !confirm) {
        setKnownLogin({ ip, run });
      } else {
        setError(errorMessage(err));
      }
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (q.isLoading) return <Loading />;
  const data = q.data;

  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      {q.error && <Alert kind="error">{errorMessage(q.error)}</Alert>}
      {error && <Alert kind="error">{error}</Alert>}
      {data && !data.proxyConfigured && <Alert kind="warning">{t("noProxy")}</Alert>}
      {data && !data.settings.enabled && <Alert kind="warning">{t("off")}</Alert>}
      {data && <p className="muted">{t("yourIp", { ip: data.yourIp })}</p>}

      {data && (
        <>
          <Proposals
            proposals={data.proposals}
            canManage={canManage}
            busy={busy}
            onDecide={(p, decision) =>
              void act(
                (confirm) => api.post(`/api/security/proposals/${p.id}/${decision}`, { confirmKnownLogins: confirm }),
                p.ip,
              )
            }
          />
          <Rules
            rules={data.rules}
            canManage={canManage}
            busy={busy}
            onAdd={(body) => act((confirm) => api.post("/api/security/rules", { ...body, confirmKnownLogins: confirm }), body.ip)}
            onRemove={setRemoving}
          />
          <SettingsCard settings={data.settings} canManage={canManage} onSaved={refresh} />
        </>
      )}

      {knownLogin && (
        <Dialog
          title={t("confirmKnownTitle")}
          onClose={() => setKnownLogin(null)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setKnownLogin(null)}>
                {c("cancel")}
              </button>
              <button
                className="btn btn-danger"
                disabled={busy}
                onClick={async () => {
                  const pending = knownLogin;
                  setKnownLogin(null);
                  await act(pending.run, pending.ip, true);
                }}
              >
                {t("confirmKnownAction")}
              </button>
            </>
          }
        >
          <p>{t("confirmKnownBody", { ip: knownLogin.ip })}</p>
        </Dialog>
      )}

      {removing && (
        <Dialog
          title={t("confirmRemoveTitle", { ip: removing.ip })}
          onClose={() => setRemoving(null)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setRemoving(null)}>
                {c("keep")}
              </button>
              <button
                className="btn btn-danger"
                disabled={busy}
                onClick={async () => {
                  const rule = removing;
                  setRemoving(null);
                  await act(() => api.del(`/api/security/rules/${encodeURIComponent(rule.ip)}`), rule.ip);
                }}
              >
                {t("remove")}
              </button>
            </>
          }
        >
          <p>{removing.kind === "block" ? t("confirmRemoveBlock") : t("confirmRemoveAllow")}</p>
        </Dialog>
      )}
    </>
  );
}

function Proposals({
  proposals,
  canManage,
  busy,
  onDecide,
}: {
  proposals: IpProposalDto[];
  canManage: boolean;
  busy: boolean;
  onDecide: (p: IpProposalDto, decision: "block" | "whitelist" | "dismiss") => void;
}) {
  const t = useT(messages);
  const s = useT(signalMessages);
  const f = useFormat();
  return (
    <div className="card" style={{ padding: 0 }}>
      <div className="card-header" style={{ padding: "16px 16px 0" }}>
        <div>
          <h4>{t("proposals")}</h4>
          <div className="muted">{t("proposalsHint")}</div>
        </div>
      </div>
      {proposals.length === 0 ? (
        <p className="muted" style={{ padding: "0 16px 16px" }}>
          {t("noProposals")}
        </p>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{t("address")}</th>
                <th>{t("reasons")}</th>
                <th className="hide-mobile">{t("paths")}</th>
                <th className="hide-mobile">{t("lastSeen")}</th>
                {canManage && <th />}
              </tr>
            </thead>
            <tbody>
              {proposals.map((p) => (
                <tr key={p.id}>
                  <td>
                    <code>{p.ip}</code>
                    <div className="chips" style={{ marginTop: 4 }}>
                      {p.autoBlockActive && <span className="chip chip-error">{t("autoBlockedUntil", { when: f.when(p.autoBlockExpiresAt) })}</span>}
                      {p.autoBlocked && !p.autoBlockActive && <span className="chip chip-muted">{t("autoBlockLapsed")}</span>}
                      {p.knownLogin && <span className="chip chip-warning">{t("knownLogin")}</span>}
                    </div>
                  </td>
                  <td>
                    <div className="chips">
                      {p.reasons.map((r) => (
                        <span key={r} className="chip">
                          {s(r)}: {f.number(p.evidence.counts[r] ?? 0)}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="hide-mobile">
                    {p.evidence.samplePaths.length ? (
                      <div className="ip-paths">
                        {p.evidence.samplePaths.map((path) => (
                          <code key={path}>{path}</code>
                        ))}
                      </div>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="hide-mobile" title={`${t("firstSeen")}: ${f.when(p.firstSeenAt)}`}>
                    {f.when(p.lastSeenAt)}
                  </td>
                  {canManage && (
                    <td>
                      <div className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
                        <button className="btn btn-danger" disabled={busy} onClick={() => onDecide(p, "block")}>
                          {t("block")}
                        </button>
                        <button className="btn btn-secondary" disabled={busy} onClick={() => onDecide(p, "whitelist")}>
                          {t("allow")}
                        </button>
                        <button className="btn btn-ghost" disabled={busy} onClick={() => onDecide(p, "dismiss")}>
                          {t("dismiss")}
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Rules({
  rules,
  canManage,
  busy,
  onAdd,
  onRemove,
}: {
  rules: IpRuleDto[];
  canManage: boolean;
  busy: boolean;
  onAdd: (body: { ip: string; kind: IpRuleKind; reason?: string }) => Promise<boolean>;
  onRemove: (rule: IpRuleDto) => void;
}) {
  const t = useT(messages);
  const k = useT(kindMessages);
  const c = useT(common);
  const f = useFormat();
  const [ip, setIp] = useState("");
  const [kind, setKind] = useState<IpRuleKind>("block");
  const [reason, setReason] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (await onAdd({ ip: ip.trim(), kind, reason: reason.trim() || undefined })) {
      setIp("");
      setReason("");
    }
  }

  return (
    <div className="card" style={{ padding: 0 }}>
      <div className="card-header" style={{ padding: "16px 16px 0" }}>
        <div>
          <h4>{t("rules")}</h4>
          <div className="muted">{t("rulesHint")}</div>
        </div>
      </div>
      {canManage && (
        <form onSubmit={submit} className="ip-add" style={{ padding: "0 16px" }}>
          <Field label={t("ipLabel")} htmlFor="ip-new" hint={t("ipHint")}>
            <input id="ip-new" className="input" value={ip} onChange={(e) => setIp(e.target.value)} placeholder="192.0.2.10" required maxLength={100} />
          </Field>
          <Field label={t("kind")} htmlFor="ip-kind">
            <select id="ip-kind" className="input" value={kind} onChange={(e) => setKind(e.target.value as IpRuleKind)}>
              <option value="block">{k("block")}</option>
              <option value="whitelist">{k("whitelist")}</option>
            </select>
          </Field>
          <Field label={t("reasonOptional")} htmlFor="ip-reason">
            <input id="ip-reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={L.reasonLength} />
          </Field>
          <div className="field ip-add-button">
            <button className="btn btn-primary" disabled={busy || !ip.trim()}>
              {c("add")}
            </button>
          </div>
        </form>
      )}
      {rules.length === 0 ? (
        <p className="muted" style={{ padding: "0 16px 16px" }}>
          {t("noRules")}
        </p>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{t("address")}</th>
                <th>{t("kind")}</th>
                <th className="hide-mobile">{t("source")}</th>
                <th className="hide-mobile">{t("reason")}</th>
                <th className="hide-mobile">{t("expires")}</th>
                <th className="num">{t("hits")}</th>
                <th className="hide-mobile">{t("lastHit")}</th>
                {canManage && <th />}
              </tr>
            </thead>
            <tbody>
              {rules.map((r) => (
                <tr key={r.ip}>
                  <td>
                    <code>{r.ip}</code>
                  </td>
                  <td>
                    <div className="chips">
                      <span className={`chip ${r.kind === "block" ? "chip-error" : "chip-ok"}`}>{k(r.kind)}</span>
                      {r.kind === "block" && r.protected && (
                        <span className="chip chip-muted" title={t("neverBlockedHint")}>
                          {t("neverBlocked")}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="hide-mobile">{r.source === "auto" ? t("automatic") : (r.createdBy ?? "—")}</td>
                  <td className="hide-mobile">{r.reason ?? "—"}</td>
                  <td className="hide-mobile">{r.expiresAt ? f.when(r.expiresAt) : t("permanent")}</td>
                  <td className="num">{f.number(r.hitCount)}</td>
                  <td className="hide-mobile">{f.when(r.lastHitAt)}</td>
                  {canManage && (
                    <td>
                      <button className="btn btn-ghost" disabled={busy} onClick={() => onRemove(r)}>
                        {t("remove")}
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const NUMBER_FIELDS = [
  "windowMinutes",
  "scannerThreshold",
  "autoBlockHours",
  "rateLimitThreshold",
  "csrfThreshold",
  "failedLoginThreshold",
] as const;

function SettingsCard({ settings, canManage, onSaved }: { settings: IpBlockingSettings; canManage: boolean; onSaved: () => Promise<void> }) {
  const t = useT(messages);
  const c = useT(common);
  const [form, setForm] = useState(settings);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => setForm(settings), [settings]);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await api.put("/api/security/settings", form);
      await onSaved();
      setSaved(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={save}>
      <h4>{t("settings")}</h4>
      <p className="muted">{t("settingsHint")}</p>
      {error && <Alert kind="error">{error}</Alert>}
      {saved && <Alert kind="ok">{c("saved")}</Alert>}
      <label className="check-row">
        <input
          type="checkbox"
          className="checkbox"
          checked={form.enabled}
          disabled={!canManage}
          onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
        />
        <div>
          <div>{t("enabled")}</div>
          <div className="desc">{t("enabledHint")}</div>
        </div>
      </label>
      <div className="grid-2">
        {NUMBER_FIELDS.map((key) => (
          <Field key={key} label={t(key)} htmlFor={`ip-${key}`}>
            <input
              id={`ip-${key}`}
              className="input"
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              value={form[key]}
              disabled={!canManage}
              onChange={(e) => setForm({ ...form, [key]: Number(e.target.value) })}
              required
            />
          </Field>
        ))}
      </div>
      <Field label={t("scannerPaths")} htmlFor="ip-paths" hint={t("scannerPathsHint")}>
        <textarea
          id="ip-paths"
          className="input"
          rows={6}
          value={form.scannerPaths}
          disabled={!canManage}
          maxLength={L.scannerPathsLength}
          onChange={(e) => setForm({ ...form, scannerPaths: e.target.value })}
        />
      </Field>
      {canManage && (
        <div className="row">
          <button className="btn btn-primary" disabled={busy}>
            {busy ? c("saving") : c("save")}
          </button>
          {form.scannerPaths !== DEFAULT_SCANNER_PATHS && (
            <button type="button" className="btn btn-secondary" onClick={() => setForm({ ...form, scannerPaths: DEFAULT_SCANNER_PATHS })}>
              {t("resetPaths")}
            </button>
          )}
        </div>
      )}
    </form>
  );
}
