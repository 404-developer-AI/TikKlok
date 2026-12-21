import {
  defineMessages,
  type EmployeeListItem,
  type EntraUserDto,
  type ImportResult,
  type MeResponse,
  type RoleDto,
} from "@tikklok/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { Alert, Dialog, Icon, Loading, PageHeader, initials } from "../components/ui";
import { useT } from "../i18n";
import { useCatalog } from "../i18n/catalog";
import { common } from "../i18n/common";
import { api, errorMessage } from "../lib/api";
import { can } from "../lib/auth";

const messages = defineMessages({
  en: {
    title: "Employees",
    subtitle: "Everyone with access to TikKlok. People are added by importing them from Microsoft Entra ID.",
    importFromMicrosoft: "Import from Microsoft",
    searchPlaceholder: "Search by name, e-mail, job title or department",
    name: "Name",
    jobTitle: "Job title",
    department: "Department",
    employment: "Employment",
    status: "Status",
    noMatch: "No employees match your search.",
    noneYet: "No employees yet. Import them from Microsoft.",
    selected: "{n} selected",
    importing: "Importing…",
    import: "Import",
    importN: "Import {n}",
    imported: "{n} imported",
    linked: ", {n} linked to an existing account",
    skipped: ", {n} skipped:",
    intro: "Imported people can sign in with their Microsoft account and get the roles below. They also appear as employees.",
    rolesForImported: "Roles for the imported people",
    loadingPeople: "Loading people from Microsoft…",
    clearSelection: "Clear selection",
    selectAllShown: "Select all shown",
    alreadyImported: "Already imported",
    noPeople: "No people found.",
  },
  nl: {
    title: "Werknemers",
    subtitle: "Iedereen met toegang tot TikKlok. Je voegt mensen toe door ze te importeren uit Microsoft Entra ID.",
    importFromMicrosoft: "Importeren uit Microsoft",
    searchPlaceholder: "Zoek op naam, e-mail, functie of afdeling",
    name: "Naam",
    jobTitle: "Functie",
    department: "Afdeling",
    employment: "Tewerkstelling",
    status: "Status",
    noMatch: "Geen werknemers gevonden voor je zoekopdracht.",
    noneYet: "Nog geen werknemers. Importeer ze uit Microsoft.",
    selected: "{n} geselecteerd",
    importing: "Importeren…",
    import: "Importeren",
    importN: "{n} importeren",
    imported: "{n} geïmporteerd",
    linked: ", {n} gekoppeld aan een bestaand account",
    skipped: ", {n} overgeslagen:",
    intro: "Geïmporteerde mensen kunnen aanmelden met hun Microsoft-account en krijgen de rollen hieronder. Ze verschijnen ook als werknemer.",
    rolesForImported: "Rollen voor de geïmporteerde mensen",
    loadingPeople: "Mensen ophalen uit Microsoft…",
    clearSelection: "Selectie wissen",
    selectAllShown: "Alles hieronder selecteren",
    alreadyImported: "Al geïmporteerd",
    noPeople: "Geen mensen gevonden.",
  },
});

export function EmployeesPage({ me }: { me: MeResponse }) {
  const navigate = useNavigate();
  const t = useT(messages);
  const c = useT(common);
  const cat = useCatalog();
  const employees = useQuery({ queryKey: ["employees"], queryFn: () => api.get<EmployeeListItem[]>("/api/employees") });
  const [filter, setFilter] = useState("");
  const [importing, setImporting] = useState(false);

  if (employees.isLoading) return <Loading />;
  if (employees.error) return <Alert kind="error">{errorMessage(employees.error)}</Alert>;

  const f = filter.trim().toLowerCase();
  const rows = (employees.data ?? []).filter(
    (e) =>
      !f ||
      [e.displayName, e.email, e.jobTitle, e.department].some((v) => v?.toLowerCase().includes(f)),
  );

  return (
    <>
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        actions={
          can(me, "employees.import") && (
            <button className="btn btn-primary" onClick={() => setImporting(true)}>
              <Icon name="cloud_download" />
              {t("importFromMicrosoft")}
            </button>
          )
        }
      />
      <div className="card" style={{ padding: 0 }}>
        <div style={{ padding: "14px 16px" }}>
          <input
            className="input"
            placeholder={t("searchPlaceholder")}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            style={{ maxWidth: 380 }}
          />
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{t("name")}</th>
                <th className="hide-mobile">{t("jobTitle")}</th>
                <th className="hide-mobile">{t("department")}</th>
                <th className="hide-mobile">{t("employment")}</th>
                <th>{t("status")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id} className="clickable" onClick={() => navigate(`/employees/${e.id}`)}>
                  <td>
                    <div className="row" style={{ gap: 10, flexWrap: "nowrap" }}>
                      <span className="avatar">{initials(e.displayName)}</span>
                      <div style={{ minWidth: 0 }}>
                        <div>{e.displayName}</div>
                        <div className="caption">{e.email}</div>
                      </div>
                    </div>
                  </td>
                  <td className="hide-mobile">{e.jobTitle ?? <span className="empty">—</span>}</td>
                  <td className="hide-mobile">{e.department ?? <span className="empty">—</span>}</td>
                  <td className="hide-mobile">
                    {e.employmentType ? cat.option("employmentType", e.employmentType) : <span className="empty">—</span>}
                  </td>
                  <td>{e.isActive ? <span className="chip chip-ok">{c("active")}</span> : <span className="chip chip-muted">{c("off")}</span>}</td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={5} className="empty">
                    {employees.data?.length ? t("noMatch") : t("noneYet")}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      {importing && <ImportDialog onClose={() => setImporting(false)} />}
    </>
  );
}

function ImportDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const t = useT(messages);
  const c = useT(common);
  const cat = useCatalog();
  const people = useQuery({
    queryKey: ["entra-users"],
    queryFn: () => api.get<EntraUserDto[]>("/api/employees/entra-users"),
    retry: false,
    staleTime: 0,
  });
  const roles = useQuery({ queryKey: ["roles"], queryFn: () => api.get<RoleDto[]>("/api/admin/roles") });
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [roleIds, setRoleIds] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);

  // Default role: the built-in Employee role.
  const chosenRoles = roleIds ?? (roles.data?.filter((r) => r.builtInKey === "employee").map((r) => r.id) ?? []);

  const f = filter.trim().toLowerCase();
  const visible = useMemo(
    () =>
      (people.data ?? []).filter(
        (p) => !f || [p.displayName, p.email, p.jobTitle, p.department].some((v) => v?.toLowerCase().includes(f)),
      ),
    [people.data, f],
  );
  const selectable = visible.filter((p) => !p.imported);
  const allVisibleSelected = selectable.length > 0 && selectable.every((p) => selected.has(p.id));

  function toggle(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  }

  function toggleAllVisible() {
    const next = new Set(selected);
    for (const p of selectable) {
      if (allVisibleSelected) next.delete(p.id);
      else next.add(p.id);
    }
    setSelected(next);
  }

  function toggleRole(id: string) {
    setRoleIds(chosenRoles.includes(id) ? chosenRoles.filter((r) => r !== id) : [...chosenRoles, id]);
  }

  async function runImport() {
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<ImportResult>("/api/employees/import", { userIds: [...selected], roleIds: chosenRoles });
      setResult(res);
      setSelected(new Set());
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["employees"] }),
        queryClient.invalidateQueries({ queryKey: ["entra-users"] }),
        queryClient.invalidateQueries({ queryKey: ["users"] }),
        queryClient.invalidateQueries({ queryKey: ["roles"] }),
      ]);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      title={t("importFromMicrosoft")}
      onClose={onClose}
      footer={
        <>
          <span className="muted small" style={{ marginRight: "auto" }}>
            {t("selected", { n: selected.size })}
          </span>
          <button className="btn btn-secondary" onClick={onClose}>
            {c("close")}
          </button>
          <button className="btn btn-primary" onClick={runImport} disabled={busy || selected.size === 0}>
            {busy ? t("importing") : selected.size ? t("importN", { n: selected.size }) : t("import")}
          </button>
        </>
      }
    >
      {error && <Alert kind="error">{error}</Alert>}
      {result && (
        <Alert kind={result.skipped.length ? "warning" : "ok"}>
          {t("imported", { n: result.imported })}
          {result.linked ? t("linked", { n: result.linked }) : ""}
          {result.skipped.length > 0 && (
            <>
              {t("skipped", { n: result.skipped.length })}
              <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                {result.skipped.map((s) => (
                  <li key={s.id}>{s.reason}</li>
                ))}
              </ul>
            </>
          )}
        </Alert>
      )}

      <p className="muted small" style={{ marginBottom: 10 }}>
        {t("intro")}
      </p>

      <div className="overline" style={{ marginBottom: 2 }}>
        {t("rolesForImported")}
      </div>
      <div className="chips" style={{ marginBottom: 14, gap: 6 }}>
        {roles.data?.map((r) => (
          <label key={r.id} className={`chip ${chosenRoles.includes(r.id) ? "chip-ok" : ""}`} style={{ cursor: "pointer", height: 26, gap: 6 }}>
            <input type="checkbox" className="checkbox" checked={chosenRoles.includes(r.id)} onChange={() => toggleRole(r.id)} />
            {cat.role(r).name}
          </label>
        ))}
      </div>

      {people.isLoading && <div className="muted">{t("loadingPeople")}</div>}
      {people.error && <Alert kind="error">{errorMessage(people.error)}</Alert>}
      {people.data && (
        <>
          <div className="row" style={{ marginBottom: 8 }}>
            <input className="input" placeholder={c("search")} value={filter} onChange={(e) => setFilter(e.target.value)} style={{ flex: 1, minWidth: 180 }} />
            <button type="button" className="btn btn-secondary" onClick={toggleAllVisible} disabled={selectable.length === 0}>
              {allVisibleSelected ? t("clearSelection") : t("selectAllShown")}
            </button>
          </div>
          <div className="import-list">
            {visible.map((p) => (
              <label key={p.id} className={`check-row import-row ${p.imported ? "is-imported" : ""}`}>
                <input
                  type="checkbox"
                  className="checkbox"
                  checked={p.imported || selected.has(p.id)}
                  disabled={p.imported}
                  onChange={() => toggle(p.id)}
                />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div>
                    {p.displayName} {p.imported && <span className="chip">{t("alreadyImported")}</span>}
                  </div>
                  <div className="desc">
                    {p.email}
                    {p.jobTitle ? ` · ${p.jobTitle}` : ""}
                    {p.department ? ` · ${p.department}` : ""}
                  </div>
                </div>
              </label>
            ))}
            {visible.length === 0 && <div className="empty" style={{ padding: 12 }}>{t("noPeople")}</div>}
          </div>
        </>
      )}
    </Dialog>
  );
}
