import { defineMessages, type MeResponse, type RoleDto, type UserDto } from "@tikklok/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Alert, Dialog, Field, Icon, Loading, PageHeader } from "../components/ui";
import { api, errorMessage } from "../lib/api";
import { can } from "../lib/auth";
import { useT } from "../i18n";
import { useCatalog } from "../i18n/catalog";
import { common } from "../i18n/common";
import { useFormat } from "../lib/format";

const messages = defineMessages({
  en: {
    title: "Users",
    subtitle: "Access and roles. New people are added by importing them under Employees.",
    search: "Search by name or e-mail",
    name: "Name",
    roles: "Roles",
    signIn: "Sign-in",
    lastSignIn: "Last sign-in",
    status: "Status",
    password: "Password",
    notSignedIn: "Not signed in yet",
    email: "E-mail",
    builtIn: "Built-in",
    access: "Access",
    accountActive: "Account is active",
    accountActiveHint: "Turning it off signs the user out everywhere at once.",
  },
  nl: {
    title: "Gebruikers",
    subtitle: "Toegang en rollen. Nieuwe mensen voeg je toe door ze te importeren onder Werknemers.",
    search: "Zoeken op naam of e-mail",
    name: "Naam",
    roles: "Rollen",
    signIn: "Aanmelden",
    lastSignIn: "Laatst aangemeld",
    status: "Status",
    password: "Wachtwoord",
    notSignedIn: "Nog niet aangemeld",
    email: "E-mail",
    builtIn: "Ingebouwd",
    access: "Toegang",
    accountActive: "Account is actief",
    accountActiveHint: "Uitzetten meldt de gebruiker meteen overal af.",
  },
});

export function UsersPage({ me }: { me: MeResponse }) {
  const t = useT(messages);
  const c = useT(common);
  const cat = useCatalog();
  const fmt = useFormat();
  const users = useQuery({ queryKey: ["users"], queryFn: () => api.get<UserDto[]>("/api/admin/users") });
  const roles = useQuery({ queryKey: ["roles"], queryFn: () => api.get<RoleDto[]>("/api/admin/roles") });
  const [editing, setEditing] = useState<UserDto | null>(null);
  const [filter, setFilter] = useState("");
  const manage = can(me, "users.manage");

  if (users.isLoading || roles.isLoading) return <Loading />;
  if (users.error) return <Alert kind="error">{errorMessage(users.error)}</Alert>;

  const roleName = new Map(roles.data?.map((r) => [r.id, cat.role(r).name]));
  const f = filter.trim().toLowerCase();
  const rows = (users.data ?? []).filter((u) => !f || u.displayName.toLowerCase().includes(f) || u.email.toLowerCase().includes(f));

  return (
    <>
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
      />
      <div className="card" style={{ padding: 0 }}>
        <div style={{ padding: "14px 16px" }}>
          <input className="input" placeholder={t("search")} aria-label={t("search")} value={filter} onChange={(e) => setFilter(e.target.value)} style={{ maxWidth: 320 }} />
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{t("name")}</th>
                <th>{t("roles")}</th>
                <th className="hide-mobile">{t("signIn")}</th>
                <th className="hide-mobile">{t("lastSignIn")}</th>
                <th>{t("status")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.id} className={manage ? "clickable" : undefined} onClick={() => manage && setEditing(u)}>
                  <td>
                    <div>{u.displayName}</div>
                    <div className="caption">{u.email}</div>
                  </td>
                  <td>
                    <div className="chips">
                      {u.roleIds.length ? u.roleIds.map((id) => <span key={id} className="chip">{roleName.get(id) ?? "?"}</span>) : <span className="empty">—</span>}
                    </div>
                  </td>
                  <td className="hide-mobile">
                    {u.linkedToEntra && <span className="chip chip-info">Microsoft</span>} {u.hasPassword && <span className="chip">{t("password")}</span>}
                    {!u.linkedToEntra && !u.hasPassword && <span className="caption">{t("notSignedIn")}</span>}
                  </td>
                  <td className="hide-mobile">{fmt.when(u.lastLoginAt)}</td>
                  <td>{u.isActive ? <span className="chip chip-ok">{c("active")}</span> : <span className="chip chip-muted">{c("off")}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {editing && <UserDialog user={editing} roles={roles.data ?? []} meId={me.user.id} onClose={() => setEditing(null)} />}
    </>
  );
}

function UserDialog({ user, roles, meId, onClose }: { user: UserDto; roles: RoleDto[]; meId: string; onClose: () => void }) {
  const t = useT(messages);
  const c = useT(common);
  const cat = useCatalog();
  const queryClient = useQueryClient();
  const [displayName, setDisplayName] = useState(user.displayName);
  const [isActive, setIsActive] = useState(user.isActive);
  const [roleIds, setRoleIds] = useState<string[]>(user.roleIds);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const toggle = (id: string) => setRoleIds(roleIds.includes(id) ? roleIds.filter((r) => r !== id) : [...roleIds, id]);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api.patch(`/api/admin/users/${user.id}`, { displayName, isActive, roleIds });
      await queryClient.invalidateQueries({ queryKey: ["users"] });
      await queryClient.invalidateQueries({ queryKey: ["roles"] });
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      await queryClient.invalidateQueries({ queryKey: ["employees"] });
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      title={user.displayName}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose}>
            {c("cancel")}
          </button>
          <button className="btn btn-primary" onClick={save} disabled={busy}>
            {busy ? c("saving") : c("save")}
          </button>
        </>
      }
    >
      {error && <Alert kind="error">{error}</Alert>}
      <div className="grid-2">
        <Field label={t("name")} htmlFor="u-name">
          <input id="u-name" className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
        </Field>
        <Field label={t("email")} htmlFor="u-email">
          <input id="u-email" className="input" type="email" value={user.email} disabled />
        </Field>
      </div>
      <div className="overline" style={{ marginBottom: 4 }}>
        {t("roles")}
      </div>
      {roles.map((r) => (
        <label key={r.id} className="check-row">
          <input type="checkbox" className="checkbox" checked={roleIds.includes(r.id)} onChange={() => toggle(r.id)} />
          <div>
            <div>
              {cat.role(r).name} {r.builtInKey && <span className="chip">{t("builtIn")}</span>}
            </div>
            <div className="desc">{cat.role(r).description || "—"}</div>
          </div>
        </label>
      ))}
      {user.id !== meId && (
        <>
          <div className="overline" style={{ margin: "12px 0 4px" }}>
            {t("access")}
          </div>
          <label className="check-row">
            <input type="checkbox" className="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
            <div>
              <div>{t("accountActive")}</div>
              <div className="desc">{t("accountActiveHint")}</div>
            </div>
          </label>
        </>
      )}
    </Dialog>
  );
}
