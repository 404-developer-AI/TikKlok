import { PERMISSIONS, defineMessages, type RoleDto } from "@tikklok/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Alert, Dialog, Field, Icon, Loading, PageHeader } from "../components/ui";
import { useT } from "../i18n";
import { useCatalog } from "../i18n/catalog";
import { common } from "../i18n/common";
import { api, errorMessage } from "../lib/api";

const messages = defineMessages({
  en: {
    title: "Roles",
    subtitle: "A role is a set of permissions. Built-in roles are fixed; copy one to make your own.",
    newRole: "New role",
    role: "Role",
    type: "Type",
    permissions: "Permissions",
    users: "Users",
    builtIn: "Built-in",
    custom: "Custom",
    copySuffix: "{name} (copy)",
    copy: "Copy",
    removeUsersFirst: "Remove this role from its users first.",
    readOnly: "Built-in roles cannot be changed. Copy this role to make a custom version.",
    name: "Name",
    description: "Description",
  },
  nl: {
    title: "Rollen",
    subtitle: "Een rol is een set permissies. Ingebouwde rollen liggen vast; kopieer er een om je eigen rol te maken.",
    newRole: "Nieuwe rol",
    role: "Rol",
    type: "Type",
    permissions: "Permissies",
    users: "Gebruikers",
    builtIn: "Ingebouwd",
    custom: "Eigen",
    copySuffix: "{name} (kopie)",
    copy: "Kopiëren",
    removeUsersFirst: "Haal deze rol eerst weg bij de gebruikers die ze hebben.",
    readOnly: "Ingebouwde rollen kan je niet wijzigen. Kopieer deze rol om een eigen versie te maken.",
    name: "Naam",
    description: "Omschrijving",
  },
});

/** Groups of the permission catalog, in catalog order. */
const GROUPS = [...new Set(PERMISSIONS.map((p) => p.group))].map((group) => ({
  group,
  items: PERMISSIONS.filter((p) => p.group === group),
}));

export function RolesPage() {
  const t = useT(messages);
  const cat = useCatalog();
  const roles = useQuery({ queryKey: ["roles"], queryFn: () => api.get<RoleDto[]>("/api/admin/roles") });
  const [editing, setEditing] = useState<{ role: RoleDto | null; copyFrom?: RoleDto } | null>(null);

  if (roles.isLoading) return <Loading />;
  if (roles.error) return <Alert kind="error">{errorMessage(roles.error)}</Alert>;

  return (
    <>
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        actions={
          <button className="btn btn-primary" onClick={() => setEditing({ role: null })}>
            <Icon name="add" />
            {t("newRole")}
          </button>
        }
      />
      <div className="card" style={{ padding: 0 }}>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{t("role")}</th>
                <th>{t("type")}</th>
                <th>{t("permissions")}</th>
                <th>{t("users")}</th>
              </tr>
            </thead>
            <tbody>
              {roles.data!.map((r) => (
                <tr key={r.id} className="clickable" onClick={() => setEditing({ role: r })}>
                  <td>
                    <div>{cat.role(r).name}</div>
                    <div className="caption">{cat.role(r).description || "—"}</div>
                  </td>
                  <td>{r.builtInKey ? <span className="chip">{t("builtIn")}</span> : <span className="chip chip-ok">{t("custom")}</span>}</td>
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
  const t = useT(messages);
  const c = useT(common);
  const cat = useCatalog();
  const queryClient = useQueryClient();
  const readOnly = Boolean(role?.builtInKey);
  const source = role ?? copyFrom;
  const [name, setName] = useState(role ? cat.role(role).name : copyFrom ? t("copySuffix", { name: cat.role(copyFrom).name }) : "");
  const [description, setDescription] = useState(source ? cat.role(source).description : "");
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
      title={role ? cat.role(role).name : t("newRole")}
      onClose={onClose}
      footer={
        readOnly ? (
          <>
            <button className="btn btn-secondary" onClick={onClose}>
              {c("close")}
            </button>
            <button className="btn btn-primary" onClick={() => onCopy(role!)}>
              <Icon name="content_copy" />
              {t("copy")}
            </button>
          </>
        ) : (
          <>
            {role && (
              <button className="btn btn-danger" onClick={remove} disabled={busy || role.userCount > 0} title={role.userCount > 0 ? t("removeUsersFirst") : undefined}>
                {c("delete")}
              </button>
            )}
            <span className="spacer" />
            <button className="btn btn-secondary" onClick={onClose}>
              {c("cancel")}
            </button>
            <button className="btn btn-primary" onClick={save} disabled={busy || !name.trim()}>
              {busy ? c("saving") : c("save")}
            </button>
          </>
        )
      }
    >
      {error && <Alert kind="error">{error}</Alert>}
      {readOnly && <Alert kind="info">{t("readOnly")}</Alert>}
      <div className="grid-2">
        <Field label={t("name")} htmlFor="r-name">
          <input id="r-name" className="input" value={name} onChange={(e) => setName(e.target.value)} disabled={readOnly} />
        </Field>
        <Field label={t("description")} htmlFor="r-desc">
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
  const cat = useCatalog();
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
        {cat.group(group)}
        <span className="caption">
          {count}/{items.length}
        </span>
      </label>
      {items.map((p) => (
        <label key={p.key} className="check-row">
          <input type="checkbox" className="checkbox" checked={selected.has(p.key)} disabled={readOnly} onChange={(e) => onToggle(p.key, e.target.checked)} />
          <div>
            <div>{cat.permission(p.key).label}</div>
            <div className="desc">{cat.permission(p.key).description}</div>
          </div>
        </label>
      ))}
    </div>
  );
}
