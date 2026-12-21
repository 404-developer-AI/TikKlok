import {
  COUNTER_UNITS,
  EMPLOYMENT_TYPES,
  GENDERS,
  LANGUAGES,
  MARITAL_STATUSES,
  formatNationalNumber,
  isValidIban,
  isValidNationalNumber,
  labelOf,
  type CounterDto,
  type DocumentDto,
  type EmployeeAdministrative,
  type EmployeeDetail,
  type EmployeePersonal,
  type EmployeeSensitive,
  type MeResponse,
} from "@tikklok/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, NavLink, Navigate, Route, Routes, useParams } from "react-router";
import { Alert, Dialog, Field, Icon, Loading, initials } from "../components/ui";
import { api, errorMessage } from "../lib/api";
import { can } from "../lib/auth";
import { formatWhen } from "../lib/format";

interface Section {
  path: string;
  label: string;
  icon: string;
  permission?: string;
}

const SECTIONS: Section[] = [
  { path: "personal", label: "Personal data", icon: "person" },
  { path: "administrative", label: "Administrative data", icon: "badge" },
  { path: "counters", label: "Counters", icon: "bar_chart" },
  { path: "documents", label: "Documents", icon: "description", permission: "employees.documents.view" },
];

export function EmployeeDetailPage({ me }: { me: MeResponse }) {
  const { id } = useParams<{ id: string }>();
  const employee = useQuery({ queryKey: ["employee", id], queryFn: () => api.get<EmployeeDetail>(`/api/employees/${id}`) });

  if (employee.isLoading) return <Loading />;
  if (employee.error || !employee.data) return <Alert kind="error">{errorMessage(employee.error)}</Alert>;
  const e = employee.data;
  const sections = SECTIONS.filter((s) => !s.permission || can(me, s.permission));
  const base = `/employees/${e.id}`;
  const subtitle = [e.administrative.jobTitle, e.administrative.department].filter(Boolean).join(" · ");

  return (
    <>
      <Link to="/employees" className="back-link">
        <Icon name="arrow_back" /> Employees
      </Link>
      <div className="card employee-header">
        <span className="avatar avatar-lg">{initials(e.displayName)}</span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <h4 style={{ marginBottom: 2 }}>{e.displayName}</h4>
          <div className="muted">{subtitle || "—"}</div>
          <div className="caption">{e.email}</div>
        </div>
        <dl className="header-facts hide-mobile">
          <div>
            <dt>Employment</dt>
            <dd>{labelOf(EMPLOYMENT_TYPES, e.administrative.employmentType)}</dd>
          </div>
          <div>
            <dt>Last sign-in</dt>
            <dd>{formatWhen(e.lastLoginAt)}</dd>
          </div>
        </dl>
        {e.isActive ? <span className="chip chip-ok">Active</span> : <span className="chip chip-muted">Off</span>}
      </div>

      <div className="employee-layout">
        <nav className="subnav" aria-label="Employee sections">
          {sections.map((s) => (
            <NavLink key={s.path} to={`${base}/${s.path}`}>
              <Icon name={s.icon} />
              {s.label}
            </NavLink>
          ))}
        </nav>
        <div className="card employee-content">
          <Routes>
            <Route index element={<Navigate to={`${base}/personal`} replace />} />
            <Route path="personal" element={<PersonalSection employee={e} canEdit={can(me, "employees.edit")} />} />
            <Route
              path="administrative"
              element={<AdministrativeSection employee={e} canEdit={can(me, "employees.edit")} canSensitive={can(me, "employees.sensitive")} />}
            />
            <Route path="counters" element={<CountersSection employeeId={e.id} canManage={can(me, "employees.counters")} />} />
            {can(me, "employees.documents.view") && (
              <Route path="documents" element={<DocumentsSection employeeId={e.id} canManage={can(me, "employees.documents.manage")} />} />
            )}
            <Route path="*" element={<Navigate to={`${base}/personal`} replace />} />
          </Routes>
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Shared form bits
// ---------------------------------------------------------------------------

function useSave(employeeId: string) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<{ busy: boolean; message: { kind: "ok" | "error"; text: string } | null }>({
    busy: false,
    message: null,
  });
  async function save(url: string, body: unknown) {
    setState({ busy: true, message: null });
    try {
      await api.put(url, body);
      await queryClient.invalidateQueries({ queryKey: ["employee", employeeId] });
      await queryClient.invalidateQueries({ queryKey: ["employees"] });
      setState({ busy: false, message: { kind: "ok", text: "Saved." } });
    } catch (err) {
      setState({ busy: false, message: { kind: "error", text: errorMessage(err) } });
    }
  }
  return { ...state, save };
}

function TextInput(props: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  type?: string;
  hint?: ReactNode;
  placeholder?: string;
}) {
  return (
    <Field label={props.label} htmlFor={props.id} hint={props.hint}>
      <input
        id={props.id}
        className="input"
        type={props.type ?? "text"}
        value={props.value}
        placeholder={props.placeholder}
        disabled={props.disabled}
        onChange={(e) => props.onChange(e.target.value)}
      />
    </Field>
  );
}

function SelectInput(props: {
  id: string;
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  return (
    <Field label={props.label} htmlFor={props.id}>
      <select id={props.id} className="input" value={props.value} disabled={props.disabled} onChange={(e) => props.onChange(e.target.value)}>
        <option value="">—</option>
        {props.options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

function SaveBar({ busy, message, canEdit }: { busy: boolean; message: { kind: "ok" | "error"; text: string } | null; canEdit: boolean }) {
  if (!canEdit) return <div className="caption">You can view this data but not change it.</div>;
  return (
    <div className="row" style={{ marginTop: 4 }}>
      <button className="btn btn-primary" disabled={busy}>
        {busy ? "Saving…" : "Save"}
      </button>
      {message?.kind === "ok" && <span className="chip chip-ok">{message.text}</span>}
      {message?.kind === "error" && <span className="error-text">{message.text}</span>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Personal data
// ---------------------------------------------------------------------------

function PersonalSection({ employee, canEdit }: { employee: EmployeeDetail; canEdit: boolean }) {
  const [form, setForm] = useState<EmployeePersonal>(employee.personal);
  useEffect(() => setForm(employee.personal), [employee.personal]);
  const { busy, message, save } = useSave(employee.id);
  const set = (k: keyof EmployeePersonal) => (v: string) => setForm({ ...form, [k]: v });
  const d = !canEdit;

  function submit(e: FormEvent) {
    e.preventDefault();
    void save(`/api/employees/${employee.id}/personal`, form);
  }

  return (
    <form onSubmit={submit}>
      <h5>Personal data</h5>
      <div className="grid-2">
        <TextInput id="p-first" label="First name" value={form.firstName} onChange={set("firstName")} disabled={d} />
        <TextInput id="p-last" label="Last name" value={form.lastName} onChange={set("lastName")} disabled={d} />
        <TextInput id="p-email" label="Work e-mail" value={employee.email} onChange={() => {}} disabled hint="From Microsoft Entra ID." />
        <TextInput id="p-private-email" label="Private e-mail" type="email" value={form.privateEmail} onChange={set("privateEmail")} disabled={d} />
        <TextInput id="p-mobile" label="Mobile phone" type="tel" value={form.mobilePhone} onChange={set("mobilePhone")} disabled={d} />
      </div>

      <div className="overline section-title">Address</div>
      <div className="grid-address">
        <TextInput id="p-street" label="Street" value={form.street} onChange={set("street")} disabled={d} />
        <TextInput id="p-number" label="Number" value={form.houseNumber} onChange={set("houseNumber")} disabled={d} />
        <TextInput id="p-postal" label="Postal code" value={form.postalCode} onChange={set("postalCode")} disabled={d} />
        <TextInput id="p-city" label="City" value={form.city} onChange={set("city")} disabled={d} />
        <TextInput id="p-country" label="Country" value={form.country} onChange={set("country")} disabled={d} />
      </div>

      <div className="overline section-title">In case of emergency</div>
      <div className="grid-2">
        <TextInput id="p-ice-name" label="Contact person" value={form.emergencyContactName} onChange={set("emergencyContactName")} disabled={d} />
        <TextInput id="p-ice-phone" label="Phone" type="tel" value={form.emergencyContactPhone} onChange={set("emergencyContactPhone")} disabled={d} />
      </div>

      <Field label="Internal comment" htmlFor="p-comment" hint="Only for HR and management. The employee does not see this.">
        <textarea id="p-comment" className="input" rows={3} value={form.internalComment} disabled={d} onChange={(e) => set("internalComment")(e.target.value)} />
      </Field>
      <SaveBar busy={busy} message={message} canEdit={canEdit} />
    </form>
  );
}

// ---------------------------------------------------------------------------
// Administrative data (+ sensitive)
// ---------------------------------------------------------------------------

function AdministrativeSection({ employee, canEdit, canSensitive }: { employee: EmployeeDetail; canEdit: boolean; canSensitive: boolean }) {
  const [form, setForm] = useState<EmployeeAdministrative>(employee.administrative);
  useEffect(() => setForm(employee.administrative), [employee.administrative]);
  const { busy, message, save } = useSave(employee.id);
  const DATE_KEYS: (keyof EmployeeAdministrative)[] = ["startDate", "endDate", "birthDate", "idCardExpiry"];
  const set = (k: keyof EmployeeAdministrative) => (v: string) => setForm({ ...form, [k]: v === "" && DATE_KEYS.includes(k) ? null : v });
  const d = !canEdit;

  function submit(e: FormEvent) {
    e.preventDefault();
    void save(`/api/employees/${employee.id}/administrative`, form);
  }

  return (
    <>
      <form onSubmit={submit}>
        <h5>Administrative data</h5>
        <div className="overline section-title">Employment</div>
        <div className="grid-2">
          <TextInput id="a-number" label="Employee number" value={form.employeeNumber} onChange={set("employeeNumber")} disabled={d} />
          <SelectInput id="a-type" label="Employment type" value={form.employmentType} options={EMPLOYMENT_TYPES} onChange={set("employmentType")} disabled={d} />
          <TextInput id="a-job" label="Job title" value={form.jobTitle} onChange={set("jobTitle")} disabled={d} />
          <TextInput id="a-dept" label="Department" value={form.department} onChange={set("department")} disabled={d} />
          <TextInput id="a-start" label="Start date" type="date" value={form.startDate ?? ""} onChange={set("startDate")} disabled={d} />
          <TextInput id="a-end" label="End date" type="date" value={form.endDate ?? ""} onChange={set("endDate")} disabled={d} hint="Leave empty for an open-ended contract." />
          <Field label="Hours per week" htmlFor="a-hours">
            <input
              id="a-hours"
              className="input"
              type="number"
              min={0}
              max={80}
              step={0.5}
              value={form.weeklyHours ?? ""}
              disabled={d}
              onChange={(e) => setForm({ ...form, weeklyHours: e.target.value === "" ? null : Number(e.target.value) })}
            />
          </Field>
          <SelectInput id="a-lang" label="Language" value={form.language} options={LANGUAGES} onChange={set("language")} disabled={d} />
        </div>

        <div className="overline section-title">Identity</div>
        <div className="grid-2">
          <TextInput id="a-nat" label="Nationality" value={form.nationality} onChange={set("nationality")} disabled={d} />
          <SelectInput id="a-gender" label="Gender" value={form.gender} options={GENDERS} onChange={set("gender")} disabled={d} />
          <TextInput id="a-birth" label="Date of birth" type="date" value={form.birthDate ?? ""} onChange={set("birthDate")} disabled={d} />
          <TextInput id="a-birthplace" label="Place of birth" value={form.birthPlace} onChange={set("birthPlace")} disabled={d} />
          <SelectInput id="a-marital" label="Marital status" value={form.maritalStatus} options={MARITAL_STATUSES} onChange={set("maritalStatus")} disabled={d} />
          <TextInput id="a-idexp" label="Identity card valid until" type="date" value={form.idCardExpiry ?? ""} onChange={set("idCardExpiry")} disabled={d} />
          <TextInput id="a-bic" label="BIC" value={form.bic} onChange={set("bic")} disabled={d} placeholder="GEBABEBB" />
        </div>
        <SaveBar busy={busy} message={message} canEdit={canEdit} />
      </form>

      <hr className="divider-line" />
      <SensitiveForm employee={employee} canSensitive={canSensitive} />
    </>
  );
}

function SensitiveForm({ employee, canSensitive }: { employee: EmployeeDetail; canSensitive: boolean }) {
  const initial: EmployeeSensitive = employee.sensitive ?? { nationalNumber: "", idCardNumber: "", iban: "" };
  const [form, setForm] = useState<EmployeeSensitive>(initial);
  useEffect(() => setForm(employee.sensitive ?? { nationalNumber: "", idCardNumber: "", iban: "" }), [employee.sensitive]);
  const { busy, message, save } = useSave(employee.id);

  const nnInvalid = form.nationalNumber !== "" && !isValidNationalNumber(form.nationalNumber);
  const ibanInvalid = form.iban !== "" && !isValidIban(form.iban);

  if (!canSensitive) {
    const shown = (set: boolean) => (set ? <span className="chip">Filled in</span> : <span className="empty">—</span>);
    return (
      <div>
        <h5>
          <Icon name="lock" /> Sensitive data
        </h5>
        <p className="muted small">You do not have permission to see these values.</p>
        <dl className="facts">
          <dt>National register number</dt>
          <dd>{shown(employee.sensitiveSet.nationalNumber)}</dd>
          <dt>Identity card number</dt>
          <dd>{shown(employee.sensitiveSet.idCardNumber)}</dd>
          <dt>Bank account (IBAN)</dt>
          <dd>{shown(employee.sensitiveSet.iban)}</dd>
        </dl>
      </div>
    );
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (nnInvalid || ibanInvalid) return;
    void save(`/api/employees/${employee.id}/sensitive`, form);
  }

  return (
    <form onSubmit={submit}>
      <h5>
        <Icon name="lock" /> Sensitive data
      </h5>
      <p className="muted small">Stored encrypted. Changes are logged without the values.</p>
      <div className="grid-2">
        <TextInput
          id="s-nn"
          label="National register number"
          value={form.nationalNumber}
          onChange={(v) => setForm({ ...form, nationalNumber: v })}
          hint={nnInvalid ? <span className="error-text">This number is not valid.</span> : form.nationalNumber ? formatNationalNumber(form.nationalNumber) : "11 digits"}
        />
        <TextInput id="s-id" label="Identity card number" value={form.idCardNumber} onChange={(v) => setForm({ ...form, idCardNumber: v })} />
        <TextInput
          id="s-iban"
          label="Bank account (IBAN)"
          value={form.iban}
          onChange={(v) => setForm({ ...form, iban: v })}
          placeholder="BE00 0000 0000 0000"
          hint={ibanInvalid ? <span className="error-text">This IBAN is not valid.</span> : undefined}
        />
      </div>
      <SaveBar busy={busy} message={message} canEdit />
    </form>
  );
}

// ---------------------------------------------------------------------------
// Counters
// ---------------------------------------------------------------------------

function fmt(n: number) {
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function CountersSection({ employeeId, canManage }: { employeeId: string; canManage: boolean }) {
  const counters = useQuery({
    queryKey: ["counters", employeeId],
    queryFn: () => api.get<CounterDto[]>(`/api/employees/${employeeId}/counters`),
  });
  const [editing, setEditing] = useState<CounterDto | "new" | null>(null);

  return (
    <>
      <div className="card-header">
        <div>
          <h5 style={{ margin: 0 }}>Counters</h5>
          <div className="muted small">Leave and hour balances per period. Requested and approved amounts fill in once leave requests exist.</div>
        </div>
        {canManage && (
          <button className="btn btn-secondary" onClick={() => setEditing("new")}>
            <Icon name="add" />
            Add counter
          </button>
        )}
      </div>
      {counters.error && <Alert kind="error">{errorMessage(counters.error)}</Alert>}
      {counters.isLoading ? (
        <div className="muted">Loading…</div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th className="hide-mobile">Period</th>
                <th className="num">Opening</th>
                <th className="num hide-mobile">Requested</th>
                <th className="num hide-mobile">Approved</th>
                <th className="num">Remaining</th>
                <th>Unit</th>
              </tr>
            </thead>
            <tbody>
              {counters.data?.map((c) => (
                <tr key={c.id} className={canManage ? "clickable" : undefined} onClick={() => canManage && setEditing(c)}>
                  <td>{c.name}</td>
                  <td className="hide-mobile" style={{ whiteSpace: "nowrap" }}>
                    {c.periodStart} – {c.periodEnd}
                  </td>
                  <td className="num">{fmt(c.openingBalance)}</td>
                  <td className="num hide-mobile">{fmt(c.requested)}</td>
                  <td className="num hide-mobile">{fmt(c.approved)}</td>
                  <td className="num">
                    <b>{fmt(c.remaining)}</b>
                  </td>
                  <td>{labelOf(COUNTER_UNITS, c.unit)}</td>
                </tr>
              ))}
              {counters.data?.length === 0 && (
                <tr>
                  <td colSpan={7} className="empty">
                    No counters yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {editing && <CounterDialog employeeId={employeeId} counter={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function CounterDialog({ employeeId, counter, onClose }: { employeeId: string; counter: CounterDto | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const year = new Date().getFullYear();
  const [form, setForm] = useState({
    name: counter?.name ?? "",
    unit: counter?.unit ?? "days",
    periodStart: counter?.periodStart ?? `${year}-01-01`,
    periodEnd: counter?.periodEnd ?? `${year}-12-31`,
    openingBalance: counter ? String(counter.openingBalance) : "0",
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      await queryClient.invalidateQueries({ queryKey: ["counters", employeeId] });
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  const body = () => ({ ...form, openingBalance: Number(form.openingBalance.replace(",", ".")) });
  const base = `/api/employees/${employeeId}/counters`;

  return (
    <Dialog
      title={counter ? counter.name : "Add counter"}
      onClose={onClose}
      footer={
        <>
          {counter && (
            <button className="btn btn-danger" disabled={busy} onClick={() => run(() => api.del(`${base}/${counter.id}`))}>
              Delete
            </button>
          )}
          <span className="spacer" />
          <button className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn btn-primary"
            disabled={busy || !form.name.trim()}
            onClick={() => run(() => (counter ? api.put(`${base}/${counter.id}`, body()) : api.post(base, body())))}
          >
            {busy ? "Saving…" : "Save"}
          </button>
        </>
      }
    >
      {error && <Alert kind="error">{error}</Alert>}
      <div className="grid-2">
        <TextInput id="c-name" label="Name" value={form.name} onChange={(v) => setForm({ ...form, name: v })} placeholder="Statutory holiday" />
        <SelectInput id="c-unit" label="Unit" value={form.unit} options={COUNTER_UNITS} onChange={(v) => setForm({ ...form, unit: (v || "days") as typeof form.unit })} />
        <TextInput id="c-start" label="Period from" type="date" value={form.periodStart} onChange={(v) => setForm({ ...form, periodStart: v })} />
        <TextInput id="c-end" label="Period until" type="date" value={form.periodEnd} onChange={(v) => setForm({ ...form, periodEnd: v })} />
        <TextInput id="c-open" label="Opening balance" value={form.openingBalance} onChange={(v) => setForm({ ...form, openingBalance: v })} hint="The balance at the start of the period." />
      </div>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Documents
// ---------------------------------------------------------------------------

const DOCUMENT_CATEGORIES = ["Contract", "Contract amendment", "Identity document", "Certificate", "Medical", "Payroll", "Other"];

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function DocumentsSection({ employeeId, canManage }: { employeeId: string; canManage: boolean }) {
  const queryClient = useQueryClient();
  const docs = useQuery({
    queryKey: ["documents", employeeId],
    queryFn: () => api.get<DocumentDto[]>(`/api/employees/${employeeId}/documents`),
  });
  const fileRef = useRef<HTMLInputElement>(null);
  const [category, setCategory] = useState("Contract");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<DocumentDto | null>(null);
  const base = `/api/employees/${employeeId}/documents`;

  async function uploadFile(file: File) {
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("category", category); // fields before the file
      form.append("file", file);
      await api.upload(base, form);
      await queryClient.invalidateQueries({ queryKey: ["documents", employeeId] });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function remove(doc: DocumentDto) {
    setError(null);
    try {
      await api.del(`${base}/${doc.id}`);
      setConfirmDelete(null);
      await queryClient.invalidateQueries({ queryKey: ["documents", employeeId] });
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <>
      <h5>Documents</h5>
      {canManage && (
        <div className="row upload-row">
          <select className="input" value={category} onChange={(e) => setCategory(e.target.value)} style={{ width: 200 }}>
            {DOCUMENT_CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <input
            ref={fileRef}
            type="file"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void uploadFile(file);
            }}
          />
          <button className="btn btn-secondary" disabled={busy} onClick={() => fileRef.current?.click()}>
            <Icon name="upload_file" />
            {busy ? "Uploading…" : "Upload document"}
          </button>
          <span className="caption">Max. 15 MB per file.</span>
        </div>
      )}
      {error && <Alert kind="error">{error}</Alert>}
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Document</th>
              <th className="hide-mobile">Category</th>
              <th className="hide-mobile">Uploaded</th>
              <th className="num hide-mobile">Size</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {docs.data?.map((doc) => (
              <tr key={doc.id}>
                <td style={{ wordBreak: "break-word" }}>
                  <a href={`${base}/${doc.id}/download`}>{doc.fileName}</a>
                </td>
                <td className="hide-mobile">{doc.category || <span className="empty">—</span>}</td>
                <td className="hide-mobile">
                  {formatWhen(doc.uploadedAt)}
                  {doc.uploadedBy && <div className="caption">{doc.uploadedBy}</div>}
                </td>
                <td className="num hide-mobile">{formatSize(doc.sizeBytes)}</td>
                <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                  <a className="btn btn-ghost" href={`${base}/${doc.id}/download`} title="Download" aria-label={`Download ${doc.fileName}`}>
                    <Icon name="download" />
                  </a>
                  {canManage && (
                    <button className="btn btn-ghost" onClick={() => setConfirmDelete(doc)} title="Delete" aria-label={`Delete ${doc.fileName}`}>
                      <Icon name="delete_outline" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {docs.data?.length === 0 && (
              <tr>
                <td colSpan={5} className="empty">
                  No documents yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {confirmDelete && (
        <Dialog
          title="Delete document"
          onClose={() => setConfirmDelete(null)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setConfirmDelete(null)}>
                Cancel
              </button>
              <button className="btn btn-primary" onClick={() => remove(confirmDelete)}>
                Delete
              </button>
            </>
          }
        >
          <p>
            Delete <b>{confirmDelete.fileName}</b>? It cannot be restored, except from a database backup.
          </p>
        </Dialog>
      )}
    </>
  );
}
