import {
  EMPLOYMENT_TYPES,
  labelOf,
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
import { api, errorMessage } from "../lib/api";
import { can } from "../lib/auth";

export function EmployeesPage({ me }: { me: MeResponse }) {
  const navigate = useNavigate();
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
        title="Employees"
        subtitle="Everyone with access to TikKlok. People are added by importing them from Microsoft Entra ID."
        actions={
          can(me, "employees.import") && (
            <button className="btn btn-primary" onClick={() => setImporting(true)}>
              <Icon name="cloud_download" />
              Import from Microsoft
            </button>
          )
        }
      />
      <div className="card" style={{ padding: 0 }}>
        <div style={{ padding: "14px 16px" }}>
          <input
            className="input"
            placeholder="Search by name, e-mail, job title or department"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            style={{ maxWidth: 380 }}
          />
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th className="hide-mobile">Job title</th>
                <th className="hide-mobile">Department</th>
                <th className="hide-mobile">Employment</th>
                <th>Status</th>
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
                    {e.employmentType ? labelOf(EMPLOYMENT_TYPES, e.employmentType) : <span className="empty">—</span>}
                  </td>
                  <td>{e.isActive ? <span className="chip chip-ok">Active</span> : <span className="chip chip-muted">Off</span>}</td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={5} className="empty">
                    {employees.data?.length ? "No employees match your search." : "No employees yet. Import them from Microsoft."}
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
      title="Import from Microsoft"
      onClose={onClose}
      footer={
        <>
          <span className="muted small" style={{ marginRight: "auto" }}>
            {selected.size} selected
          </span>
          <button className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
          <button className="btn btn-primary" onClick={runImport} disabled={busy || selected.size === 0}>
            {busy ? "Importing…" : `Import ${selected.size || ""}`.trim()}
          </button>
        </>
      }
    >
      {error && <Alert kind="error">{error}</Alert>}
      {result && (
        <Alert kind={result.skipped.length ? "warning" : "ok"}>
          {result.imported} imported
          {result.linked ? `, ${result.linked} linked to an existing account` : ""}
          {result.skipped.length > 0 && (
            <>
              , {result.skipped.length} skipped:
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
        Imported people can sign in with their Microsoft account and get the roles below. They also appear as employees.
      </p>

      <div className="overline" style={{ marginBottom: 2 }}>
        Roles for the imported people
      </div>
      <div className="chips" style={{ marginBottom: 14, gap: 6 }}>
        {roles.data?.map((r) => (
          <label key={r.id} className={`chip ${chosenRoles.includes(r.id) ? "chip-ok" : ""}`} style={{ cursor: "pointer", height: 26, gap: 6 }}>
            <input type="checkbox" className="checkbox" checked={chosenRoles.includes(r.id)} onChange={() => toggleRole(r.id)} />
            {r.name}
          </label>
        ))}
      </div>

      {people.isLoading && <div className="muted">Loading people from Microsoft…</div>}
      {people.error && <Alert kind="error">{errorMessage(people.error)}</Alert>}
      {people.data && (
        <>
          <div className="row" style={{ marginBottom: 8 }}>
            <input className="input" placeholder="Search" value={filter} onChange={(e) => setFilter(e.target.value)} style={{ flex: 1, minWidth: 180 }} />
            <button type="button" className="btn btn-secondary" onClick={toggleAllVisible} disabled={selectable.length === 0}>
              {allVisibleSelected ? "Clear selection" : "Select all shown"}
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
                    {p.displayName} {p.imported && <span className="chip">Already imported</span>}
                  </div>
                  <div className="desc">
                    {p.email}
                    {p.jobTitle ? ` · ${p.jobTitle}` : ""}
                    {p.department ? ` · ${p.department}` : ""}
                  </div>
                </div>
              </label>
            ))}
            {visible.length === 0 && <div className="empty" style={{ padding: 12 }}>No people found.</div>}
          </div>
        </>
      )}
    </Dialog>
  );
}
