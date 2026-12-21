import type { EquipmentField, EquipmentFileDto, EquipmentItemDto, EquipmentTypeDto, EquipmentValue } from "@tikklok/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Link } from "react-router";
import { Alert, Dialog, Field, Icon } from "../components/ui";
import { api, errorMessage } from "../lib/api";

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function formatDate(v: string | null) {
  if (!v) return "";
  const [y, m, d] = v.split("-");
  return `${d}/${m}/${y}`;
}

function show(field: EquipmentField, v: EquipmentValue | undefined): string {
  if (v === null || v === undefined || v === "") return "";
  if (field.kind === "date") return formatDate(String(v));
  if (field.kind === "number") return Number(v).toLocaleString();
  return String(v);
}

/** A short title: the first two filled text fields, e.g. "Brand Model". */
function titleOf(item: EquipmentItemDto, type: EquipmentTypeDto | undefined): string {
  const parts = (type?.fields ?? [])
    .filter((f) => f.kind === "text" && item.values[f.id])
    .slice(0, 2)
    .map((f) => String(item.values[f.id]));
  return parts.join(" ") || item.typeName;
}

export function EquipmentSection({ employeeId, canManage, canManageTypes }: { employeeId: string; canManage: boolean; canManageTypes: boolean }) {
  const items = useQuery({
    queryKey: ["equipment", employeeId],
    queryFn: () => api.get<EquipmentItemDto[]>(`/api/employees/${employeeId}/equipment`),
  });
  const types = useQuery({ queryKey: ["equipment-types"], queryFn: () => api.get<EquipmentTypeDto[]>("/api/equipment-types") });
  const [editing, setEditing] = useState<{ item: EquipmentItemDto | null; type: EquipmentTypeDto } | null>(null);
  const [choosing, setChoosing] = useState(false);

  const typeOf = (id: string) => types.data?.find((t) => t.id === id);
  const inUse = items.data?.filter((i) => !i.returnedOn) ?? [];
  const returned = items.data?.filter((i) => i.returnedOn) ?? [];
  const activeTypes = types.data?.filter((t) => t.active) ?? [];

  const card = (item: EquipmentItemDto) => {
    const type = typeOf(item.typeId);
    return (
      <EquipmentCard
        key={item.id}
        item={item}
        type={type}
        employeeId={employeeId}
        onEdit={canManage && type ? () => setEditing({ item, type }) : undefined}
      />
    );
  };

  return (
    <>
      <div className="card-header">
        <div>
          <h5 style={{ margin: 0 }}>Equipment</h5>
          <div className="muted small">What this employee has in use, such as a car, phone, laptop or work clothing.</div>
        </div>
        {canManage && (
          <button className="btn btn-secondary" onClick={() => setChoosing(true)} disabled={!types.data}>
            <Icon name="add" />
            Add equipment
          </button>
        )}
      </div>
      {(items.error || types.error) && <Alert kind="error">{errorMessage(items.error ?? types.error)}</Alert>}
      {items.isLoading || types.isLoading ? (
        <div className="muted">Loading…</div>
      ) : (
        <>
          {inUse.length === 0 && <div className="empty equipment-empty">No equipment in use.</div>}
          <div className="equipment-list">{inUse.map(card)}</div>
          {returned.length > 0 && (
            <>
              <div className="section-title" style={{ marginTop: 20 }}>
                Returned
              </div>
              <div className="equipment-list">{returned.map(card)}</div>
            </>
          )}
        </>
      )}

      {choosing && (
        <Dialog
          title="Add equipment"
          onClose={() => setChoosing(false)}
          footer={
            <button className="btn btn-secondary" onClick={() => setChoosing(false)}>
              Cancel
            </button>
          }
        >
          {activeTypes.length === 0 ? (
            <Alert kind="info">
              There are no equipment types yet.{" "}
              {canManageTypes ? <Link to="/admin/equipment-types">Create one first.</Link> : "Ask an admin to create one."}
            </Alert>
          ) : (
            <div className="type-picker">
              {activeTypes.map((t) => (
                <button
                  key={t.id}
                  className="type-option"
                  onClick={() => {
                    setChoosing(false);
                    setEditing({ item: null, type: t });
                  }}
                >
                  <Icon name={t.icon} />
                  {t.name}
                </button>
              ))}
            </div>
          )}
          {canManageTypes && activeTypes.length > 0 && (
            <div className="caption" style={{ marginTop: 12 }}>
              Missing a type or a field? Change them under <Link to="/admin/equipment-types">Equipment types</Link>.
            </div>
          )}
        </Dialog>
      )}

      {editing && <ItemDialog employeeId={employeeId} type={editing.type} item={editing.item} onClose={() => setEditing(null)} />}
    </>
  );
}

function EquipmentCard({
  item,
  type,
  employeeId,
  onEdit,
}: {
  item: EquipmentItemDto;
  type: EquipmentTypeDto | undefined;
  employeeId: string;
  onEdit?: () => void;
}) {
  const fields = type?.fields ?? [];
  const base = `/api/employees/${employeeId}/equipment/${item.id}/files`;
  const filled = fields.filter((f) => (f.kind === "files" ? item.files.some((x) => x.fieldId === f.id) : show(f, item.values[f.id]) !== ""));
  return (
    <div className={`equipment-card ${item.returnedOn ? "is-returned" : ""}`}>
      <div className="equipment-card-head">
        <span className="equipment-icon">
          <Icon name={item.icon} />
        </span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="equipment-title">{titleOf(item, type)}</div>
          <div className="caption">
            {item.typeName}
            {item.handedOutOn && ` · since ${formatDate(item.handedOutOn)}`}
            {item.returnedOn && ` · returned ${formatDate(item.returnedOn)}`}
          </div>
        </div>
        {onEdit && (
          <button className="btn btn-ghost" onClick={onEdit} title="Edit" aria-label={`Edit ${titleOf(item, type)}`}>
            <Icon name="edit" />
          </button>
        )}
      </div>
      {filled.length > 0 && (
        <dl className="facts equipment-facts">
          {filled.map((f) => (
            <div key={f.id} style={{ display: "contents" }}>
              <dt>{f.label}</dt>
              <dd>
                {f.kind === "files" ? (
                  <div className="file-links">
                    {item.files
                      .filter((x) => x.fieldId === f.id)
                      .map((x) => (
                        <a key={x.id} href={`${base}/${x.id}`}>
                          <Icon name="attach_file" />
                          {x.fileName}
                        </a>
                      ))}
                  </div>
                ) : (
                  <span style={{ whiteSpace: f.kind === "longtext" ? "pre-wrap" : undefined }}>{show(f, item.values[f.id])}</span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {item.notes && <div className="equipment-notes">{item.notes}</div>}
    </div>
  );
}

function ItemDialog({
  employeeId,
  type,
  item: initial,
  onClose,
}: {
  employeeId: string;
  type: EquipmentTypeDto;
  item: EquipmentItemDto | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [item, setItem] = useState(initial);
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(type.fields.filter((f) => f.kind !== "files").map((f) => [f.id, initial?.values[f.id] == null ? "" : String(initial.values[f.id])])),
  );
  const [handedOutOn, setHandedOutOn] = useState(initial?.handedOutOn ?? (initial ? "" : new Date().toISOString().slice(0, 10)));
  const [returnedOn, setReturnedOn] = useState(initial?.returnedOn ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const base = `/api/employees/${employeeId}/equipment`;
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["equipment", employeeId] });

  const missing = type.fields.filter((f) => f.required && f.kind !== "files" && !values[f.id]?.trim());

  async function save() {
    setBusy(true);
    setError(null);
    setNotice(null);
    const body = {
      values: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v.trim() === "" ? null : v.trim()])),
      handedOutOn: handedOutOn || null,
      returnedOn: returnedOn || null,
      notes,
    };
    try {
      if (item) {
        await api.put(`${base}/${item.id}`, body);
        await refresh();
        onClose();
        return;
      }
      const created = await api.post<EquipmentItemDto>(base, { ...body, typeId: type.id });
      await refresh();
      if (type.fields.some((f) => f.kind === "files")) {
        // Stay open so files such as invoices can be added to the new item.
        setItem(created);
        setNotice("Saved. You can add files now.");
        setBusy(false);
      } else {
        onClose();
      }
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  async function remove() {
    if (!item) return;
    setBusy(true);
    try {
      await api.del(`${base}/${item.id}`);
      await refresh();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Dialog
      title={item ? `${type.name}` : `Add ${type.name.toLowerCase()}`}
      onClose={onClose}
      footer={
        confirmDelete ? (
          <>
            <span className="error-text">Delete this item and its files? Use a return date to keep its history.</span>
            <span className="spacer" />
            <button className="btn btn-secondary" onClick={() => setConfirmDelete(false)}>
              Keep
            </button>
            <button className="btn btn-danger" disabled={busy} onClick={remove}>
              Delete
            </button>
          </>
        ) : (
          <>
            {item && (
              <button className="btn btn-danger" disabled={busy} onClick={() => setConfirmDelete(true)}>
                Delete
              </button>
            )}
            <span className="spacer" />
            <button className="btn btn-secondary" onClick={onClose}>
              {notice ? "Close" : "Cancel"}
            </button>
            <button className="btn btn-primary" disabled={busy || missing.length > 0} onClick={save}>
              {busy ? "Saving…" : "Save"}
            </button>
          </>
        )
      }
    >
      {error && <Alert kind="error">{error}</Alert>}
      {notice && <Alert kind="ok">{notice}</Alert>}
      <div className="grid-2">
        {type.fields.map((f) => {
          const id = `eq-${f.id}`;
          const label = f.required ? `${f.label} *` : f.label;
          if (f.kind === "files") {
            return (
              <div key={f.id} style={{ gridColumn: "1 / -1" }}>
                <FilesField employeeId={employeeId} item={item} field={f} onChanged={(files) => item && setItem({ ...item, files })} />
              </div>
            );
          }
          if (f.kind === "longtext") {
            return (
              <div key={f.id} style={{ gridColumn: "1 / -1" }}>
                <Field label={label} htmlFor={id}>
                  <textarea id={id} className="input" rows={3} value={values[f.id]} onChange={(e) => setValues({ ...values, [f.id]: e.target.value })} />
                </Field>
              </div>
            );
          }
          return (
            <Field key={f.id} label={label} htmlFor={id}>
              <input
                id={id}
                className="input"
                type={f.kind === "date" ? "date" : "text"}
                inputMode={f.kind === "number" ? "decimal" : undefined}
                value={values[f.id]}
                onChange={(e) => setValues({ ...values, [f.id]: e.target.value })}
              />
            </Field>
          );
        })}
        <Field label="Handed out on" htmlFor="eq-out">
          <input id="eq-out" className="input" type="date" value={handedOutOn} onChange={(e) => setHandedOutOn(e.target.value)} />
        </Field>
        <Field label="Returned on" htmlFor="eq-back" hint="Fill in when the employee gives it back.">
          <input id="eq-back" className="input" type="date" value={returnedOn} onChange={(e) => setReturnedOn(e.target.value)} />
        </Field>
        <div style={{ gridColumn: "1 / -1" }}>
          <Field label="Notes" htmlFor="eq-notes">
            <textarea id="eq-notes" className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
        </div>
      </div>
    </Dialog>
  );
}

function FilesField({
  employeeId,
  item,
  field,
  onChanged,
}: {
  employeeId: string;
  item: EquipmentItemDto | null;
  field: EquipmentField;
  onChanged: (files: EquipmentFileDto[]) => void;
}) {
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const files = item?.files.filter((f) => f.fieldId === field.id) ?? [];
  const base = item ? `/api/employees/${employeeId}/equipment/${item.id}/files` : "";

  async function reload() {
    const all = await queryClient.fetchQuery({
      queryKey: ["equipment", employeeId],
      queryFn: () => api.get<EquipmentItemDto[]>(`/api/employees/${employeeId}/equipment`),
      staleTime: 0,
    });
    onChanged(all.find((i) => i.id === item!.id)?.files ?? []);
  }

  async function upload(file: File) {
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("fieldId", field.id); // fields before the file
      form.append("file", file);
      await api.upload(base, form);
      await reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function remove(f: EquipmentFileDto) {
    setError(null);
    try {
      await api.del(`${base}/${f.id}`);
      await reload();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <Field label={field.label}>
      {!item ? (
        <div className="caption">Save first, then add files.</div>
      ) : (
        <>
          {files.map((f) => (
            <div key={f.id} className="file-row">
              <a href={`${base}/${f.id}`}>
                <Icon name="attach_file" />
                {f.fileName}
              </a>
              <span className="caption">{formatSize(f.sizeBytes)}</span>
              <span className="spacer" />
              {confirmId === f.id ? (
                <>
                  <button className="btn btn-secondary" onClick={() => setConfirmId(null)}>
                    Keep
                  </button>
                  <button className="btn btn-danger" onClick={() => remove(f)}>
                    Delete file
                  </button>
                </>
              ) : (
                <button className="btn btn-ghost" onClick={() => setConfirmId(f.id)} title="Delete" aria-label={`Delete ${f.fileName}`}>
                  <Icon name="delete_outline" />
                </button>
              )}
            </div>
          ))}
          <input
            ref={fileRef}
            type="file"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void upload(file);
            }}
          />
          <div className="row">
            <button className="btn btn-secondary" disabled={busy} onClick={() => fileRef.current?.click()}>
              <Icon name="upload_file" />
              {busy ? "Uploading…" : "Add file"}
            </button>
            <span className="caption">Max. 15 MB per file.</span>
          </div>
          {error && <div className="error-text">{error}</div>}
        </>
      )}
    </Field>
  );
}
