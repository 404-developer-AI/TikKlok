import type { MeResponse, RoleDto, UserDto } from "@tikklok/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Alert, Dialog, Field, Icon, Loading, PageHeader } from "../components/ui";
import { api, errorMessage } from "../lib/api";
import { can } from "../lib/auth";
import { formatWhen } from "../lib/format";

export function UsersPage({ me }: { me: MeResponse }) {
  const users = useQuery({ queryKey: ["users"], queryFn: () => api.get<UserDto[]>("/api/admin/users") });
  const roles = useQuery({ queryKey: ["roles"], queryFn: () => api.get<RoleDto[]>("/api/admin/roles") });
  const [editing, setEditing] = useState<UserDto | "new" | null>(null);
  const [filter, setFilter] = useState("");
  const manage = can(me, "users.manage");

  if (users.isLoading || roles.isLoading) return <Loading />;
  if (users.error) return <Alert kind="error">{errorMessage(users.error)}</Alert>;

  const roleName = new Map(roles.data?.map((r) => [r.id, r.name]));
  const f = filter.trim().toLowerCase();
  const rows = (users.data ?? []).filter((u) => !f || u.displayName.toLowerCase().includes(f) || u.email.toLowerCase().includes(f));

  return (
    <>
      <PageHeader
        title="Users"
        subtitle="People with access. Users from Entra ID appear after their first sign-in, or add them here first."
        actions={
          manage && (
            <button className="btn btn-primary" onClick={() => setEditing("new")}>
              <Icon name="person_add" />
              Add user
            </button>
          )
        }
      />
      <div className="card" style={{ padding: 0 }}>
        <div style={{ padding: "14px 16px" }}>
          <input className="input" placeholder="Search by name or e-mail" value={filter} onChange={(e) => setFilter(e.target.value)} style={{ maxWidth: 320 }} />
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Roles</th>
                <th className="hide-mobile">Sign-in</th>
                <th className="hide-mobile">Last sign-in</th>
                <th>Status</th>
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
                    {u.linkedToEntra && <span className="chip chip-info">Microsoft</span>} {u.hasPassword && <span className="chip">Password</span>}
                    {!u.linkedToEntra && !u.hasPassword && <span className="caption">Not signed in yet</span>}
                  </td>
                  <td className="hide-mobile">{formatWhen(u.lastLoginAt)}</td>
                  <td>{u.isActive ? <span className="chip chip-ok">Active</span> : <span className="chip chip-muted">Off</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {editing && <UserDialog user={editing === "new" ? null : editing} roles={roles.data ?? []} meId={me.user.id} onClose={() => setEditing(null)} />}
    </>
  );
}

function UserDialog({ user, roles, meId, onClose }: { user: UserDto | null; roles: RoleDto[]; meId: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState(user?.email ?? "");
  const [displayName, setDisplayName] = useState(user?.displayName ?? "");
  const [isActive, setIsActive] = useState(user?.isActive ?? true);
  const [roleIds, setRoleIds] = useState<string[]>(user?.roleIds ?? roles.filter((r) => r.builtInKey === "employee").map((r) => r.id));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const toggle = (id: string) => setRoleIds(roleIds.includes(id) ? roleIds.filter((r) => r !== id) : [...roleIds, id]);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      if (user) await api.patch(`/api/admin/users/${user.id}`, { displayName, isActive, roleIds });
      else await api.post("/api/admin/users", { email, displayName, roleIds });
      await queryClient.invalidateQueries({ queryKey: ["users"] });
      await queryClient.invalidateQueries({ queryKey: ["roles"] });
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      title={user ? user.displayName : "Add user"}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={save} disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </button>
        </>
      }
    >
      {error && <Alert kind="error">{error}</Alert>}
      {!user && (
        <p className="muted">The user signs in with Microsoft using this e-mail address; the account is linked on first sign-in.</p>
      )}
      <div className="grid-2">
        <Field label="Name" htmlFor="u-name">
          <input id="u-name" className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
        </Field>
        <Field label="E-mail" htmlFor="u-email">
          <input id="u-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={Boolean(user)} />
        </Field>
      </div>
      <div className="overline" style={{ marginBottom: 4 }}>
        Roles
      </div>
      {roles.map((r) => (
        <label key={r.id} className="check-row">
          <input type="checkbox" className="checkbox" checked={roleIds.includes(r.id)} onChange={() => toggle(r.id)} />
          <div>
            <div>
              {r.name} {r.builtInKey && <span className="chip">Built-in</span>}
            </div>
            <div className="desc">{r.description || "—"}</div>
          </div>
        </label>
      ))}
      {user && user.id !== meId && (
        <>
          <div className="overline" style={{ margin: "12px 0 4px" }}>
            Access
          </div>
          <label className="check-row">
            <input type="checkbox" className="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
            <div>
              <div>Account is active</div>
              <div className="desc">Turning it off signs the user out everywhere at once.</div>
            </div>
          </label>
        </>
      )}
    </Dialog>
  );
}
