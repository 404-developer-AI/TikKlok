import {
  defineMessages,
  type EquipmentField,
  type EquipmentFileDto,
  type EquipmentItemDto,
  type EquipmentTypeDto,
  type EquipmentValue,
} from "@tikklok/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Link } from "react-router";
import { Alert, Dialog, Field, Icon } from "../components/ui";
import { useT } from "../i18n";
import { common } from "../i18n/common";
import { api, errorMessage } from "../lib/api";
import { useFormat } from "../lib/format";

const messages = defineMessages({
  en: {
    title: "Equipment",
    intro: "What this employee has in use, such as a car, phone, laptop or work clothing.",
    addEquipment: "Add equipment",
    noneInUse: "No equipment in use.",
    returned: "Returned",
    noTypes: "There are no equipment types yet.",
    createTypeFirst: "Create one first.",
    askAdmin: "Ask an admin to create one.",
    missingType: "Missing a type or a field? Change them under",
    equipmentTypes: "Equipment types",
    since: "since {date}",
    returnedOnDate: "returned {date}",
    editItem: "Edit {name}",
    addItem: "Add {type}",
    confirmDelete: "Delete this item and its files? Use a return date to keep its history.",
    savedAddFiles: "Saved. You can add files now.",
    handedOutOn: "Handed out on",
    returnedOn: "Returned on",
    returnedHint: "Fill in when the employee gives it back.",
    notes: "Notes",
    saveFirst: "Save first, then add files.",
    deleteFile: "Delete file",
    deleteFileLabel: "Delete {name}",
    addFile: "Add file",
  },
  nl: {
    title: "Materiaal",
    intro: "Wat deze werknemer in gebruik heeft, zoals een auto, gsm, laptop of werkkleding.",
    addEquipment: "Materiaal toevoegen",
    noneInUse: "Geen materiaal in gebruik.",
    returned: "Teruggegeven",
    noTypes: "Er zijn nog geen materiaaltypes.",
    createTypeFirst: "Maak er eerst een aan.",
    askAdmin: "Vraag een admin om er een aan te maken.",
    missingType: "Ontbreekt er een type of een veld? Pas ze aan onder",
    equipmentTypes: "Materiaaltypes",
    since: "sinds {date}",
    returnedOnDate: "teruggegeven {date}",
    editItem: "{name} bewerken",
    addItem: "{type} toevoegen",
    confirmDelete: "Dit item en de bestanden verwijderen? Vul een teruggavedatum in om de geschiedenis te bewaren.",
    savedAddFiles: "Opgeslagen. Je kan nu bestanden toevoegen.",
    handedOutOn: "Uitgegeven op",
    returnedOn: "Teruggegeven op",
    returnedHint: "Vul in wanneer de werknemer het teruggeeft.",
    notes: "Notities",
    saveFirst: "Sla eerst op en voeg dan bestanden toe.",
    deleteFile: "Bestand verwijderen",
    deleteFileLabel: "{name} verwijderen",
    addFile: "Bestand toevoegen",
  },
});

type Format = ReturnType<typeof useFormat>;

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function show(f: Format, field: EquipmentField, v: EquipmentValue | undefined): string {
  if (v === null || v === undefined || v === "") return "";
  if (field.kind === "date") return f.date(String(v));
  if (field.kind === "number") return f.number(Number(v));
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
  const t = useT(messages);
  const c = useT(common);
  const items = useQuery({
    queryKey: ["equipment", employeeId],
    queryFn: () => api.get<EquipmentItemDto[]>(`/api/employees/${employeeId}/equipment`),
  });
  const types = useQuery({ queryKey: ["equipment-types"], queryFn: () => api.get<EquipmentTypeDto[]>("/api/equipment-types") });
  const [editing, setEditing] = useState<{ item: EquipmentItemDto | null; type: EquipmentTypeDto } | null>(null);
  const [choosing, setChoosing] = useState(false);

  const typeOf = (id: string) => types.data?.find((x) => x.id === id);
  const inUse = items.data?.filter((i) => !i.returnedOn) ?? [];
  const returned = items.data?.filter((i) => i.returnedOn) ?? [];
  const activeTypes = types.data?.filter((x) => x.active) ?? [];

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
          <h5 style={{ margin: 0 }}>{t("title")}</h5>
          <div className="muted small">{t("intro")}</div>
        </div>
        {canManage && (
          <button className="btn btn-secondary" onClick={() => setChoosing(true)} disabled={!types.data}>
            <Icon name="add" />
            {t("addEquipment")}
          </button>
        )}
      </div>
      {(items.error || types.error) && <Alert kind="error">{errorMessage(items.error ?? types.error)}</Alert>}
      {items.isLoading || types.isLoading ? (
        <div className="muted">{c("loading")}</div>
      ) : (
        <>
          {inUse.length === 0 && <div className="empty equipment-empty">{t("noneInUse")}</div>}
          <div className="equipment-list">{inUse.map(card)}</div>
          {returned.length > 0 && (
            <>
              <div className="section-title" style={{ marginTop: 20 }}>
                {t("returned")}
              </div>
              <div className="equipment-list">{returned.map(card)}</div>
            </>
          )}
        </>
      )}

      {choosing && (
        <Dialog
          title={t("addEquipment")}
          onClose={() => setChoosing(false)}
          footer={
            <button className="btn btn-secondary" onClick={() => setChoosing(false)}>
              {c("cancel")}
            </button>
          }
        >
          {activeTypes.length === 0 ? (
            <Alert kind="info">
              {t("noTypes")}{" "}
              {canManageTypes ? <Link to="/admin/equipment-types">{t("createTypeFirst")}</Link> : t("askAdmin")}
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
              {t("missingType")} <Link to="/admin/equipment-types">{t("equipmentTypes")}</Link>.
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
  const t = useT(messages);
  const c = useT(common);
  const fmt = useFormat();
  const fields = type?.fields ?? [];
  const base = `/api/employees/${employeeId}/equipment/${item.id}/files`;
  const filled = fields.filter((f) => (f.kind === "files" ? item.files.some((x) => x.fieldId === f.id) : show(fmt, f, item.values[f.id]) !== ""));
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
            {item.handedOutOn && ` · ${t("since", { date: fmt.date(item.handedOutOn) })}`}
            {item.returnedOn && ` · ${t("returnedOnDate", { date: fmt.date(item.returnedOn) })}`}
          </div>
        </div>
        {onEdit && (
          <button className="btn btn-ghost" onClick={onEdit} title={c("edit")} aria-label={t("editItem", { name: titleOf(item, type) })}>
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
                  <span style={{ whiteSpace: f.kind === "longtext" ? "pre-wrap" : undefined }}>{show(fmt, f, item.values[f.id])}</span>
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
  const t = useT(messages);
  const c = useT(common);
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
        setNotice(t("savedAddFiles"));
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
      title={item ? type.name : t("addItem", { type: type.name })}
      onClose={onClose}
      footer={
        confirmDelete ? (
          <>
            <span className="error-text">{t("confirmDelete")}</span>
            <span className="spacer" />
            <button className="btn btn-secondary" onClick={() => setConfirmDelete(false)}>
              {c("keep")}
            </button>
            <button className="btn btn-danger" disabled={busy} onClick={remove}>
              {c("delete")}
            </button>
          </>
        ) : (
          <>
            {item && (
              <button className="btn btn-danger" disabled={busy} onClick={() => setConfirmDelete(true)}>
                {c("delete")}
              </button>
            )}
            <span className="spacer" />
            <button className="btn btn-secondary" onClick={onClose}>
              {notice ? c("close") : c("cancel")}
            </button>
            <button className="btn btn-primary" disabled={busy || missing.length > 0} onClick={save}>
              {busy ? c("saving") : c("save")}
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
        <Field label={t("handedOutOn")} htmlFor="eq-out">
          <input id="eq-out" className="input" type="date" value={handedOutOn} onChange={(e) => setHandedOutOn(e.target.value)} />
        </Field>
        <Field label={t("returnedOn")} htmlFor="eq-back" hint={t("returnedHint")}>
          <input id="eq-back" className="input" type="date" value={returnedOn} onChange={(e) => setReturnedOn(e.target.value)} />
        </Field>
        <div style={{ gridColumn: "1 / -1" }}>
          <Field label={t("notes")} htmlFor="eq-notes">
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
  const t = useT(messages);
  const c = useT(common);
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
        <div className="caption">{t("saveFirst")}</div>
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
                    {c("keep")}
                  </button>
                  <button className="btn btn-danger" onClick={() => remove(f)}>
                    {t("deleteFile")}
                  </button>
                </>
              ) : (
                <button className="btn btn-ghost" onClick={() => setConfirmId(f.id)} title={c("delete")} aria-label={t("deleteFileLabel", { name: f.fileName })}>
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
              {busy ? c("uploading") : t("addFile")}
            </button>
            <span className="caption">{c("maxFileSize")}</span>
          </div>
          {error && <div className="error-text">{error}</div>}
        </>
      )}
    </Field>
  );
}
