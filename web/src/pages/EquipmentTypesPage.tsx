import {
  EQUIPMENT_LIMITS,
  defineMessages,
  type EquipmentFieldKind,
  type EquipmentTypeDto,
  type EquipmentTypeInput,
} from "@tikklok/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Alert, Dialog, Field, Icon, Loading, PageHeader } from "../components/ui";
import { useT } from "../i18n";
import { useCatalog } from "../i18n/catalog";
import { common } from "../i18n/common";
import { api, errorMessage } from "../lib/api";

const messages = defineMessages({
  en: {
    title: "Equipment types",
    subtitle: "The kinds of equipment employees can have, and the fields you fill in for each.",
    addType: "Add type",
    type: "Type",
    fields: "Fields",
    inUse: "In use",
    status: "Status",
    noTypes: "No equipment types yet.",
    addEquipmentType: "Add equipment type",
    confirmDelete: "Delete this type?",
    inUseHint: "Employees have equipment of this type. Turn it off instead.",
    name: "Name",
    namePlaceholder: "Car",
    icon: "Icon",
    activeHint: "Turned off, the type can no longer be handed out. Equipment already handed out keeps it.",
    fieldsHint: "Renaming a field keeps what was filled in. The type of a saved field cannot change; removing a field hides its values.",
    fieldName: "Field name",
    fieldType: "Field type",
    kindLocked: "The type of a saved field cannot change.",
    filesNeverRequired: "Files are never required.",
    required: "Required",
    moveUp: "Move {name} up",
    moveDown: "Move {name} down",
    remove: "Remove {name}",
    field: "field",
    addField: "Add field",
    fieldTypes: "Field types: {kinds}. Use {files} for invoices or photos.",
    defaultBrand: "Brand",
    defaultModel: "Model",
  },
  nl: {
    title: "Materiaaltypes",
    subtitle: "De soorten materiaal die werknemers kunnen hebben, en de velden die je voor elk invult.",
    addType: "Type toevoegen",
    type: "Type",
    fields: "Velden",
    inUse: "In gebruik",
    status: "Status",
    noTypes: "Nog geen materiaaltypes.",
    addEquipmentType: "Materiaaltype toevoegen",
    confirmDelete: "Dit type verwijderen?",
    inUseHint: "Werknemers hebben materiaal van dit type. Zet het type uit in de plaats.",
    name: "Naam",
    namePlaceholder: "Auto",
    icon: "Icoon",
    activeHint: "Een uitgezet type kan niet meer uitgegeven worden. Materiaal dat al is uitgegeven, behoudt het.",
    fieldsHint: "Een veld hernoemen behoudt wat ingevuld is. Het soort van een opgeslagen veld kan niet veranderen; een veld verwijderen verbergt de waarden.",
    fieldName: "Veldnaam",
    fieldType: "Soort veld",
    kindLocked: "Het soort van een opgeslagen veld kan niet veranderen.",
    filesNeverRequired: "Bestanden zijn nooit verplicht.",
    required: "Verplicht",
    moveUp: "{name} omhoog",
    moveDown: "{name} omlaag",
    remove: "{name} verwijderen",
    field: "veld",
    addField: "Veld toevoegen",
    fieldTypes: "Soorten velden: {kinds}. Gebruik {files} voor facturen of foto's.",
    defaultBrand: "Merk",
    defaultModel: "Model",
  },
});

export function EquipmentTypesPage() {
  const t = useT(messages);
  const c = useT(common);
  const types = useQuery({ queryKey: ["equipment-types"], queryFn: () => api.get<EquipmentTypeDto[]>("/api/equipment-types") });
  const [editing, setEditing] = useState<EquipmentTypeDto | "new" | null>(null);

  if (types.isLoading) return <Loading />;
  return (
    <>
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        actions={
          <button className="btn btn-primary" onClick={() => setEditing("new")}>
            <Icon name="add" />
            {t("addType")}
          </button>
        }
      />
      {types.error && <Alert kind="error">{errorMessage(types.error)}</Alert>}
      <div className="card">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{t("type")}</th>
                <th className="hide-mobile">{t("fields")}</th>
                <th className="num">{t("inUse")}</th>
                <th>{t("status")}</th>
              </tr>
            </thead>
            <tbody>
              {types.data?.map((x) => (
                <tr key={x.id} className="clickable" onClick={() => setEditing(x)}>
                  <td>
                    <span className="row" style={{ gap: 10, flexWrap: "nowrap" }}>
                      <Icon name={x.icon} />
                      {x.name}
                    </span>
                  </td>
                  <td className="hide-mobile muted">{x.fields.map((f) => f.label).join(", ") || "—"}</td>
                  <td className="num">{x.itemCount}</td>
                  <td>{x.active ? <span className="chip chip-ok">{c("active")}</span> : <span className="chip chip-muted">{c("off")}</span>}</td>
                </tr>
              ))}
              {types.data?.length === 0 && (
                <tr>
                  <td colSpan={4} className="empty">
                    {t("noTypes")}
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
  const t = useT(messages);
  const c = useT(common);
  const cat = useCatalog();
  const queryClient = useQueryClient();
  const [name, setName] = useState(type?.name ?? "");
  const [icon, setIcon] = useState(type?.icon ?? "inventory_2");
  const [active, setActive] = useState(type?.active ?? true);
  const [fields, setFields] = useState<FieldDraft[]>(
    () =>
      type?.fields.map((f) => ({ ...f, key: f.id, isNew: false })) ?? [
        { key: draftKey(), isNew: true, label: t("defaultBrand"), kind: "text", required: false },
        { key: draftKey(), isNew: true, label: t("defaultModel"), kind: "text", required: false },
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
      title={type ? type.name : t("addEquipmentType")}
      onClose={onClose}
      footer={
        confirmDelete ? (
          <>
            <span className="error-text">{t("confirmDelete")}</span>
            <span className="spacer" />
            <button className="btn btn-secondary" onClick={() => setConfirmDelete(false)}>
              {c("keep")}
            </button>
            <button className="btn btn-danger" disabled={busy} onClick={() => run(() => api.del(`/api/equipment-types/${type!.id}`))}>
              {c("delete")}
            </button>
          </>
        ) : (
          <>
            {type && (
              <button
                className="btn btn-danger"
                disabled={busy || inUse}
                title={inUse ? t("inUseHint") : undefined}
                onClick={() => setConfirmDelete(true)}
              >
                {c("delete")}
              </button>
            )}
            <span className="spacer" />
            <button className="btn btn-secondary" onClick={onClose}>
              {c("cancel")}
            </button>
            <button
              className="btn btn-primary"
              disabled={busy || !valid}
              onClick={() => run(() => (type ? api.put(`/api/equipment-types/${type.id}`, body()) : api.post("/api/equipment-types", body())))}
            >
              {busy ? c("saving") : c("save")}
            </button>
          </>
        )
      }
    >
      {error && <Alert kind="error">{error}</Alert>}
      <div className="grid-2">
        <Field label={t("name")} htmlFor="t-name">
          <input id="t-name" className="input" value={name} maxLength={EQUIPMENT_LIMITS.nameLength} placeholder={t("namePlaceholder")} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={t("icon")} htmlFor="t-icon">
          <div className="row" style={{ flexWrap: "nowrap", gap: 8 }}>
            <Icon name={icon} />
            <select id="t-icon" className="input" value={icon} onChange={(e) => setIcon(e.target.value)}>
              {cat.options("equipmentIcon").map((i) => (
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
          {c("active")}
          <div className="desc">{t("activeHint")}</div>
        </span>
      </label>

      <div className="section-title" style={{ marginTop: 12 }}>
        {t("fields")}
      </div>
      <div className="caption" style={{ marginBottom: 8 }}>
        {t("fieldsHint")}
      </div>
      <div className="field-editor">
        {fields.map((f, i) => (
          <div key={f.key} className="field-editor-row">
            <input
              className="input"
              aria-label={t("fieldName")}
              placeholder={t("fieldName")}
              value={f.label}
              maxLength={EQUIPMENT_LIMITS.fieldLabelLength}
              onChange={(e) => update(f.key, { label: e.target.value })}
            />
            <select
              className="input"
              aria-label={t("fieldType")}
              value={f.kind}
              disabled={!f.isNew}
              title={f.isNew ? undefined : t("kindLocked")}
              onChange={(e) => update(f.key, { kind: e.target.value as EquipmentFieldKind, required: e.target.value === "files" ? false : f.required })}
            >
              {cat.options("equipmentFieldKind").map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </select>
            <label className="field-required" title={f.kind === "files" ? t("filesNeverRequired") : undefined}>
              <input
                type="checkbox"
                className="checkbox"
                checked={f.required}
                disabled={f.kind === "files"}
                onChange={(e) => update(f.key, { required: e.target.checked })}
              />
              {t("required")}
            </label>
            <span className="field-editor-actions">
              <button className="btn btn-ghost" disabled={i === 0} onClick={() => move(i, -1)} aria-label={t("moveUp", { name: f.label || t("field") })}>
                <Icon name="arrow_upward" />
              </button>
              <button className="btn btn-ghost" disabled={i === fields.length - 1} onClick={() => move(i, 1)} aria-label={t("moveDown", { name: f.label || t("field") })}>
                <Icon name="arrow_downward" />
              </button>
              <button className="btn btn-ghost" onClick={() => setFields(fields.filter((x) => x.key !== f.key))} aria-label={t("remove", { name: f.label || t("field") })}>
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
        {t("addField")}
      </button>
      <div className="caption" style={{ marginTop: 8 }}>
        {t("fieldTypes", {
          kinds: cat
            .options("equipmentFieldKind")
            .map((k) => k.label)
            .join(", "),
          files: cat.option("equipmentFieldKind", "files"),
        })}
      </div>
    </Dialog>
  );
}
