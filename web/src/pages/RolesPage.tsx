import { PERMISSIONS, type RoleDto } from "@tikklok/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Alert, Dialog, Field, Icon, Loading, PageHeader } from "../components/ui";
import { api, errorMessage } from "../lib/api";

/** Groups of the permission catalog, in catalog order. */
const GROUPS = [...new Set(PERMISSIONS.map((p) => p.group))].map((group) => ({
  group,
  items: PERMISSIONS.filter((p) => p.group === group),
}));

export function RolesPage() {
  const roles = useQuery({ queryKey: ["roles"], queryFn: () => api.get<RoleDto[]>("/api/admin/roles") });
  const [editing, setEditing] = useState<{ role: RoleDto | null; copyFrom?: RoleDto } | null>(null);

  if (roles.isLoading) return <Loading />;
  if (roles.error) return <Alert kind="error">{errorMessage(roles.error)}</Alert>;

  return (
    <>
      <PageHeader
        title="Roles"
        subtitle="A role is a set of permissions. Built-in roles are fixed; copy one to make your own."
        actions={
          <button className="btn btn-primary" onClick={() => setEditing({ role: null })}>
            <Icon name="add" />
            New role
          </button>
        }
      />
      <div className="card" style={{ padding: 0 }}>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Role</th>
                <th>Type</th>
                <th>Permissions</th>
                <th>Users</th>
              </tr>
            </thead>
            <tbody>
              {roles.data!.map((r) => (
                <tr key={r.id} className="clickable" onClick={() => setEditing({ role: r })}>
                  <td>
                    <div>{r.name}</div>
                    <div className="caption">{r.description || "—"}</div>
                  </td>
                  <td>{r.builtInKey ? <span className="chip">Built-in</span> : <span className="chip chip-ok">Custom</span>}</td>
                  <td>{r.permissions.length}</td>
                  <td>{r.userCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {editing && (
        <RoleDialog
          role={editing.role}
          copyFrom={editing.copyFrom}
          onCopy={(r) => setEditing({ role: null, copyFrom: r })}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

function RoleDialog({
  role,
  copyFrom,
  onCopy,
  onClose,
}: {
  role: RoleDto | null;
  copyFrom?: RoleDto;
  onCopy: (r: RoleDto) => void;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const readOnly = Boolean(role?.builtInKey);
  const source = role ?? copyFrom;
  const [name, setName] = useState(role?.name ?? (copyFrom ? `${copyFrom.name} (copy)` : ""));
  const [description, setDescription] = useState(source?.description ?? "");
  const [selected, setSelected] = useState<Set<string>>(new Set(source?.permissions ?? []));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  /** Ticking adds what it requires; unticking removes what depends on it. */
  function toggle(key: string, on: boolean) {
    const next = new Set(selected);
    const add = (k: string) => {
      if (next.has(k)) return;
      next.add(k);
      PERMISSIONS.find((p) => p.key === k)?.requires.forEach(add);
    };
    const remove = (k: string) => {
      if (!next.has(k)) return;
      next.delete(k);
      PERMISSIONS.filter((p) => (p.requires as readonly string[]).includes(k)).forEach((p) => remove(p.key));
    };
    if (on) add(key);
    else remove(key);
    setSelected(next);
  }

  function toggleGroup(keys: string[], on: boolean) {
    const next = new Set(selected);
    for (const k of keys) {
      if (on) next.add(k);
      else next.delete(k);
    }
    // Re-apply requirements across groups.
    for (const p of PERMISSIONS) if (next.has(p.key)) p.requires.forEach((r) => next.add(r));
    for (const p of PERMISSIONS) if (next.has(p.key) && p.requires.some((r) => !next.has(r))) next.delete(p.key);
    setSelected(next);
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const body = { name, description, permissions: [...selected] };
      if (role) await api.put(`/api/admin/roles/${role.id}`, body);
      else await api.post("/api/admin/roles", body);
      await queryClient.invalidateQueries({ queryKey: ["roles"] });
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!role) return;
    setBusy(true);
    setError(null);
    try {
      await api.del(`/api/admin/roles/${role.id}`);
      await queryClient.invalidateQueries({ queryKey: ["roles"] });
      await queryClient.invalidateQueries({ queryKey: ["users"] });
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Dialog
      title={role ? role.name : "New role"}
      onClose={onClose}
      footer={
        readOnly ? (
          <>
            <button className="btn btn-secondary" onClick={onClose}>
              Close
            </button>
            <button className="btn btn-primary" onClick={() => onCopy(role!)}>
              <Icon name="content_copy" />
              Copy
            </button>
          </>
        ) : (
          <>
            {role && (
              <button className="btn btn-danger" onClick={remove} disabled={busy || role.userCount > 0} title={role.userCount > 0 ? "Remove this role from its users first." : undefined}>
                Delete
              </button>
            )}
            <span className="spacer" />
            <button className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button className="btn btn-primary" onClick={save} disabled={busy || !name.trim()}>
              {busy ? "Saving…" : "Save"}
            </button>
          </>
        )
      }
    >
      {error && <Alert kind="error">{error}</Alert>}
      {readOnly && <Alert kind="info">Built-in roles cannot be changed. Copy this role to make a custom version.</Alert>}
      <div className="grid-2">
        <Field label="Name" htmlFor="r-name">
          <input id="r-name" className="input" value={name} onChange={(e) => setName(e.target.value)} disabled={readOnly} />
        </Field>
        <Field label="Description" htmlFor="r-desc">
          <input id="r-desc" className="input" value={description} onChange={(e) => setDescription(e.target.value)} disabled={readOnly} />
        </Field>
      </div>
      {GROUPS.map(({ group, items }) => (
        <PermissionGroup
          key={group}
          group={group}
          items={items}
          selected={selected}
          readOnly={readOnly}
          onToggle={toggle}
          onToggleAll={(on) => toggleGroup(items.map((i) => i.key), on)}
        />
      ))}
    </Dialog>
  );
}

function PermissionGroup({
  group,
  items,
  selected,
  readOnly,
  onToggle,
  onToggleAll,
}: {
  group: string;
  items: (typeof PERMISSIONS)[number][];
  selected: Set<string>;
  readOnly: boolean;
  onToggle: (key: string, on: boolean) => void;
  onToggleAll: (on: boolean) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const count = items.filter((i) => selected.has(i.key)).length;
  const all = count === items.length;
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = count > 0 && !all;
  }, [count, all]);

  return (
    <div className="perm-group">
      <label className="perm-group-head">
        <input ref={ref} type="checkbox" className="checkbox" checked={all} disabled={readOnly} onChange={(e) => onToggleAll(e.target.checked)} />
        {group}
        <span className="caption">
          {count}/{items.length}
        </span>
      </label>
      {items.map((p) => (
        <label key={p.key} className="check-row">
          <input type="checkbox" className="checkbox" checked={selected.has(p.key)} disabled={readOnly} onChange={(e) => onToggle(p.key, e.target.checked)} />
          <div>
            <div>{p.label}</div>
            <div className="desc">{p.description}</div>
          </div>
        </label>
      ))}
    </div>
  );
}
