import {
  EQUIPMENT_FIELD_KINDS,
  EQUIPMENT_ICONS,
  EQUIPMENT_LIMITS,
  labelOf,
  type EquipmentFieldKind,
  type EquipmentTypeDto,
  type EquipmentTypeInput,
} from "@tikklok/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Alert, Dialog, Field, Icon, Loading, PageHeader } from "../components/ui";
import { api, errorMessage } from "../lib/api";

export function EquipmentTypesPage() {
  const types = useQuery({ queryKey: ["equipment-types"], queryFn: () => api.get<EquipmentTypeDto[]>("/api/equipment-types") });
  const [editing, setEditing] = useState<EquipmentTypeDto | "new" | null>(null);

  if (types.isLoading) return <Loading />;
  return (
    <>
      <PageHeader
        title="Equipment types"
        subtitle="The kinds of equipment employees can have, and the fields you fill in for each."
        actions={
          <button className="btn btn-primary" onClick={() => setEditing("new")}>
            <Icon name="add" />
            Add type
          </button>
        }
      />
      {types.error && <Alert kind="error">{errorMessage(types.error)}</Alert>}
      <div className="card">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Type</th>
                <th className="hide-mobile">Fields</th>
                <th className="num">In use</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {types.data?.map((t) => (
                <tr key={t.id} className="clickable" onClick={() => setEditing(t)}>
                  <td>
                    <span className="row" style={{ gap: 10, flexWrap: "nowrap" }}>
                      <Icon name={t.icon} />
                      {t.name}
                    </span>
                  </td>
                  <td className="hide-mobile muted">{t.fields.map((f) => f.label).join(", ") || "—"}</td>
                  <td className="num">{t.itemCount}</td>
                  <td>{t.active ? <span className="chip chip-ok">Active</span> : <span className="chip chip-muted">Off</span>}</td>
                </tr>
              ))}
              {types.data?.length === 0 && (
                <tr>
                  <td colSpan={4} className="empty">
                    No equipment types yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      {editing && <TypeDialog type={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

type FieldDraft = EquipmentTypeInput["fields"][number] & { key: string; isNew: boolean };

let draftCounter = 0;
const draftKey = () => `new-${++draftCounter}`;

function TypeDialog({ type, onClose }: { type: EquipmentTypeDto | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(type?.name ?? "");
  const [icon, setIcon] = useState(type?.icon ?? "inventory_2");
  const [active, setActive] = useState(type?.active ?? true);
  const [fields, setFields] = useState<FieldDraft[]>(
    () =>
      type?.fields.map((f) => ({ ...f, key: f.id, isNew: false })) ?? [
        { key: draftKey(), isNew: true, label: "Brand", kind: "text", required: false },
        { key: draftKey(), isNew: true, label: "Model", kind: "text", required: false },
      ],
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const update = (key: string, patch: Partial<FieldDraft>) => setFields(fields.map((f) => (f.key === key ? { ...f, ...patch } : f)));
  const move = (index: number, by: number) => {
    const next = [...fields];
    const [f] = next.splice(index, 1);
    next.splice(index + by, 0, f!);
    setFields(next);
  };

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      await queryClient.invalidateQueries({ queryKey: ["equipment-types"] });
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  const body = (): EquipmentTypeInput => ({
    name,
    icon,
    active,
    fields: fields.map((f) => ({ id: f.isNew ? undefined : f.id, label: f.label, kind: f.kind, required: f.required })),
  });
  const valid = name.trim() !== "" && fields.every((f) => f.label.trim() !== "");
  const inUse = (type?.itemCount ?? 0) > 0;

  return (
    <Dialog
      title={type ? type.name : "Add equipment type"}
      onClose={onClose}
      footer={
        confirmDelete ? (
          <>
            <span className="error-text">Delete this type?</span>
            <span className="spacer" />
            <button className="btn btn-secondary" onClick={() => setConfirmDelete(false)}>
              Keep
            </button>
            <button className="btn btn-danger" disabled={busy} onClick={() => run(() => api.del(`/api/equipment-types/${type!.id}`))}>
              Delete
            </button>
          </>
        ) : (
          <>
            {type && (
              <button
                className="btn btn-danger"
                disabled={busy || inUse}
                title={inUse ? "Employees have equipment of this type. Turn it off instead." : undefined}
                onClick={() => setConfirmDelete(true)}
              >
                Delete
              </button>
            )}
            <span className="spacer" />
            <button className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button
              className="btn btn-primary"
              disabled={busy || !valid}
              onClick={() => run(() => (type ? api.put(`/api/equipment-types/${type.id}`, body()) : api.post("/api/equipment-types", body())))}
            >
              {busy ? "Saving…" : "Save"}
            </button>
          </>
        )
      }
    >
      {error && <Alert kind="error">{error}</Alert>}
      <div className="grid-2">
        <Field label="Name" htmlFor="t-name">
          <input id="t-name" className="input" value={name} maxLength={EQUIPMENT_LIMITS.nameLength} placeholder="Car" onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Icon" htmlFor="t-icon">
          <div className="row" style={{ flexWrap: "nowrap", gap: 8 }}>
            <Icon name={icon} />
            <select id="t-icon" className="input" value={icon} onChange={(e) => setIcon(e.target.value)}>
              {EQUIPMENT_ICONS.map((i) => (
                <option key={i.value} value={i.value}>
                  {i.label}
                </option>
              ))}
            </select>
          </div>
        </Field>
      </div>
      <label className="check-row">
        <input type="checkbox" className="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
        <span>
          Active
          <div className="desc">Turned off, the type can no longer be handed out. Equipment already handed out keeps it.</div>
        </span>
      </label>

      <div className="section-title" style={{ marginTop: 12 }}>
        Fields
      </div>
      <div className="caption" style={{ marginBottom: 8 }}>
        Renaming a field keeps what was filled in. The type of a saved field cannot change; removing a field hides its values.
      </div>
      <div className="field-editor">
        {fields.map((f, i) => (
          <div key={f.key} className="field-editor-row">
            <input
              className="input"
              aria-label="Field name"
              placeholder="Field name"
              value={f.label}
              maxLength={EQUIPMENT_LIMITS.fieldLabelLength}
              onChange={(e) => update(f.key, { label: e.target.value })}
            />
            <select
              className="input"
              aria-label="Field type"
              value={f.kind}
              disabled={!f.isNew}
              title={f.isNew ? undefined : "The type of a saved field cannot change."}
              onChange={(e) => update(f.key, { kind: e.target.value as EquipmentFieldKind, required: e.target.value === "files" ? false : f.required })}
            >
              {EQUIPMENT_FIELD_KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </select>
            <label className="field-required" title={f.kind === "files" ? "Files are never required." : undefined}>
              <input
                type="checkbox"
                className="checkbox"
                checked={f.required}
                disabled={f.kind === "files"}
                onChange={(e) => update(f.key, { required: e.target.checked })}
              />
              Required
            </label>
            <span className="field-editor-actions">
              <button className="btn btn-ghost" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${f.label || "field"} up`}>
                <Icon name="arrow_upward" />
              </button>
              <button className="btn btn-ghost" disabled={i === fields.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${f.label || "field"} down`}>
                <Icon name="arrow_downward" />
              </button>
              <button className="btn btn-ghost" onClick={() => setFields(fields.filter((x) => x.key !== f.key))} aria-label={`Remove ${f.label || "field"}`}>
                <Icon name="close" />
              </button>
            </span>
          </div>
        ))}
      </div>
      <button
        className="btn btn-secondary"
        style={{ marginTop: 8 }}
        disabled={fields.length >= EQUIPMENT_LIMITS.fieldsPerType}
        onClick={() => setFields([...fields, { key: draftKey(), isNew: true, label: "", kind: "text", required: false }])}
      >
        <Icon name="add" />
        Add field
      </button>
      <div className="caption" style={{ marginTop: 8 }}>
        Field types: {EQUIPMENT_FIELD_KINDS.map((k) => labelOf(EQUIPMENT_FIELD_KINDS, k.value)).join(", ")}. Use <i>Files</i> for invoices or photos.
      </div>
    </Dialog>
  );
}
