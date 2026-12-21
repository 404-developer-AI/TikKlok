import {
  PAYROLL_CODES_WORKED,
  defineMessages,
  formatNationalNumber,
  isValidIban,
  isValidNationalNumber,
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
import { useLocale, useT } from "../i18n";
import { useLeaveAmount } from "../i18n/leave";
import { useCatalog } from "../i18n/catalog";
import { common } from "../i18n/common";
import { api, errorMessage } from "../lib/api";
import { can } from "../lib/auth";
import { useFormat } from "../lib/format";
import { CalendarSection } from "./EmployeeCalendar";
import { EquipmentSection } from "./EmployeeEquipment";

const messages = defineMessages({
  en: {
    employees: "Employees",
    employment: "Employment",
    lastSignIn: "Last sign-in",
    sectionsLabel: "Employee sections",
    sectionPersonal: "Personal data",
    sectionAdministrative: "Administrative data",
    sectionCounters: "Counters",
    sectionEquipment: "Equipment",
    sectionDocuments: "Documents",
    sectionCalendar: "Calendar",
    // Personal data
    firstName: "First name",
    lastName: "Last name",
    workEmail: "Work e-mail",
    workEmailHint: "From Microsoft Entra ID.",
    privateEmail: "Private e-mail",
    mobilePhone: "Mobile phone",
    address: "Address",
    street: "Street",
    houseNumber: "Number",
    postalCode: "Postal code",
    city: "City",
    country: "Country",
    emergency: "In case of emergency",
    contactPerson: "Contact person",
    phone: "Phone",
    internalComment: "Internal comment",
    internalCommentHint: "Only for HR and management. The employee does not see this.",
    // Administrative data
    employeeNumber: "Employee number",
    payrollTitle: "Payroll export",
    payrollInternal: "Internal number",
    payrollInternalHint: "The employee's number at the social secretariat.",
    payrollContract: "Contract number",
    payrollContractHint: "Usually 1.",
    employmentType: "Employment type",
    jobTitle: "Job title",
    department: "Department",
    startDate: "Start date",
    endDate: "End date",
    endDateHint: "Leave empty for an open-ended contract.",
    hoursPerWeek: "Hours per week",
    language: "Language",
    identity: "Identity",
    nationality: "Nationality",
    gender: "Gender",
    birthDate: "Date of birth",
    birthPlace: "Place of birth",
    maritalStatus: "Marital status",
    idCardExpiry: "Identity card valid until",
    bic: "BIC",
    // Sensitive data
    sensitiveData: "Sensitive data",
    filledIn: "Filled in",
    noSensitivePermission: "You do not have permission to see these values.",
    nationalNumber: "National register number",
    idCardNumber: "Identity card number",
    iban: "Bank account (IBAN)",
    sensitiveStored: "Stored encrypted. Changes are logged without the values.",
    nationalNumberInvalid: "This number is not valid.",
    nationalNumberHint: "11 digits",
    ibanInvalid: "This IBAN is not valid.",
    // Counters
    countersIntro: "Leave balances for the calendar year.",
    noHolidayTemplate: "No public holiday template is linked for {year}, so public holidays on a day off are not added. Link one under Planning → Employees.",
    earnedDaysNote: "{counter} {n}: public holidays on a day off — {days}.",
    accruedNote: "{counter} {n}: automatic monthly increase — {months}.",
    lockedNote: "{counter}: {n} still locked in {year}, released by an automatic increase (not in Remaining yet). Next release: {next} on {date}.",
    countersSetStart: "Set the start balance at the beginning of the year.",
    countersLater: "Requested and approved amounts come from leave requests and the leave entered on days in Hours.",
    previousYear: "Previous year",
    nextYear: "Next year",
    counter: "Counter",
    payrollCode: "Payroll code",
    start: "Start",
    requested: "Requested",
    earned: "Added",
    earnedTitle: "Paid public holiday: public holidays on a day off (weekend or no planning). Recuperation: the difference of approved days in Hours (overtime adds, short time takes away). Plus automatic monthly increases (Planning → Counters).",
    approved: "Approved",
    remaining: "Remaining",
    unit: "Unit",
    counterDialogTitle: "{counter} {year}",
    startBalance: "Start balance ({unit})",
    startBalanceHint: "The balance on 1 January {year}. Payroll code {code}.",
    startBalanceHintWork: "The balance on 1 January {year}. Time taken counts as hours worked (payroll code {code}).",
    countsAsWork: "Counts as work",
    countsAsWorkTitle: "No payroll code of its own: time taken is exported as hours worked ({code}).",
    // Documents
    uploadDocument: "Upload document",
    document: "Document",
    category: "Category",
    uploaded: "Uploaded",
    size: "Size",
    downloadFile: "Download {name}",
    deleteFile: "Delete {name}",
    noDocuments: "No documents yet.",
    deleteDocument: "Delete document",
    deleteDocumentConfirm: "Delete {name}? It cannot be restored, except from a database backup.",
    categoryLabel: "Document category",
    catContract: "Contract",
    catContractAmendment: "Contract amendment",
    catIdentity: "Identity document",
    catCertificate: "Certificate",
    catMedical: "Medical",
    catPayroll: "Payroll",
    catOther: "Other",
  },
  nl: {
    employees: "Werknemers",
    employment: "Tewerkstelling",
    lastSignIn: "Laatst aangemeld",
    sectionsLabel: "Onderdelen van de werknemer",
    sectionPersonal: "Persoonlijke gegevens",
    sectionAdministrative: "Administratieve gegevens",
    sectionCounters: "Tellers",
    sectionEquipment: "Materiaal",
    sectionDocuments: "Documenten",
    sectionCalendar: "Agenda",
    firstName: "Voornaam",
    lastName: "Achternaam",
    workEmail: "Werk-e-mail",
    workEmailHint: "Uit Microsoft Entra ID.",
    privateEmail: "Privé-e-mail",
    mobilePhone: "Gsm",
    address: "Adres",
    street: "Straat",
    houseNumber: "Nummer",
    postalCode: "Postcode",
    city: "Gemeente",
    country: "Land",
    emergency: "In geval van nood",
    contactPerson: "Contactpersoon",
    phone: "Telefoon",
    internalComment: "Interne opmerking",
    internalCommentHint: "Alleen voor HR en directie. De werknemer ziet dit niet.",
    employeeNumber: "Personeelsnummer",
    payrollTitle: "Loonexport",
    payrollInternal: "Intern nummer",
    payrollInternalHint: "Het nummer van de werknemer bij het sociaal secretariaat.",
    payrollContract: "Contractnummer",
    payrollContractHint: "Meestal 1.",
    employmentType: "Soort tewerkstelling",
    jobTitle: "Functie",
    department: "Afdeling",
    startDate: "Startdatum",
    endDate: "Einddatum",
    endDateHint: "Laat leeg voor een contract van onbepaalde duur.",
    hoursPerWeek: "Uren per week",
    language: "Taal",
    identity: "Identiteit",
    nationality: "Nationaliteit",
    gender: "Geslacht",
    birthDate: "Geboortedatum",
    birthPlace: "Geboorteplaats",
    maritalStatus: "Burgerlijke staat",
    idCardExpiry: "Identiteitskaart geldig tot",
    bic: "BIC",
    sensitiveData: "Gevoelige gegevens",
    filledIn: "Ingevuld",
    noSensitivePermission: "Je hebt geen toestemming om deze waarden te zien.",
    nationalNumber: "Rijksregisternummer",
    idCardNumber: "Identiteitskaartnummer",
    iban: "Bankrekening (IBAN)",
    sensitiveStored: "Versleuteld bewaard. Wijzigingen worden gelogd zonder de waarden.",
    nationalNumberInvalid: "Dit nummer is niet geldig.",
    nationalNumberHint: "11 cijfers",
    ibanInvalid: "Dit IBAN-nummer is niet geldig.",
    countersIntro: "Verlofsaldo's voor het kalenderjaar.",
    noHolidayTemplate: "Er is geen feestdagentemplate gekoppeld voor {year}, dus feestdagen op een vrije dag komen er niet bij. Koppel er een onder Planning → Werknemers.",
    earnedDaysNote: "{counter} {n}: feestdagen op een vrije dag — {days}.",
    accruedNote: "{counter} {n}: automatische maandelijkse verhoging — {months}.",
    lockedNote: "{counter}: nog {n} geblokkeerd in {year}, komt vrij met een automatische verhoging (nog niet in Resterend). Volgende vrijgave: {next} op {date}.",
    countersSetStart: "Vul het startsaldo in aan het begin van het jaar.",
    countersLater: "Aangevraagde en goedgekeurde hoeveelheden komen uit de verlofaanvragen en het verlof dat op dagen in Prestaties staat.",
    previousYear: "Vorig jaar",
    nextYear: "Volgend jaar",
    counter: "Teller",
    payrollCode: "Looncode",
    start: "Start",
    requested: "Aangevraagd",
    earned: "Bijgekomen",
    earnedTitle: "Betaalde feestdag: feestdagen op een vrije dag (weekend of niet gepland). Recuperatie: het verschil van goedgekeurde dagen in Prestaties (overuren erbij, minuren eraf). Plus automatische maandelijkse verhogingen (Planning → Tellers).",
    approved: "Goedgekeurd",
    remaining: "Resterend",
    unit: "Eenheid",
    counterDialogTitle: "{counter} {year}",
    startBalance: "Startsaldo ({unit})",
    startBalanceHint: "Het saldo op 1 januari {year}. Looncode {code}.",
    startBalanceHintWork: "Het saldo op 1 januari {year}. Opgenomen uren tellen als gewerkte uren (looncode {code}).",
    countsAsWork: "Telt als prestatie",
    countsAsWorkTitle: "Geen eigen looncode: opgenomen uren gaan als gewerkte uren naar de loonexport ({code}).",
    uploadDocument: "Document uploaden",
    document: "Document",
    category: "Categorie",
    uploaded: "Geüpload",
    size: "Grootte",
    downloadFile: "{name} downloaden",
    deleteFile: "{name} verwijderen",
    noDocuments: "Nog geen documenten.",
    deleteDocument: "Document verwijderen",
    deleteDocumentConfirm: "{name} verwijderen? Dit kan niet ongedaan worden gemaakt, behalve met een databaseback-up.",
    categoryLabel: "Documentcategorie",
    catContract: "Contract",
    catContractAmendment: "Bijlage bij het contract",
    catIdentity: "Identiteitsdocument",
    catCertificate: "Attest",
    catMedical: "Medisch",
    catPayroll: "Loon",
    catOther: "Andere",
  },
});

type Key = keyof (typeof messages)["en"];

/** Renders a translated sentence with `{name}` shown in bold. */
function withBold(text: string, name: string): ReactNode {
  const [before, after] = text.split("{name}");
  return (
    <>
      {before}
      <b>{name}</b>
      {after}
    </>
  );
}

interface Section {
  path: string;
  label: Key;
  icon: string;
  permission?: string;
}

const SECTIONS: Section[] = [
  { path: "personal", label: "sectionPersonal", icon: "person" },
  { path: "administrative", label: "sectionAdministrative", icon: "badge" },
  { path: "counters", label: "sectionCounters", icon: "bar_chart" },
  { path: "equipment", label: "sectionEquipment", icon: "devices", permission: "equipment.view" },
  { path: "documents", label: "sectionDocuments", icon: "description", permission: "employees.documents.view" },
  { path: "calendar", label: "sectionCalendar", icon: "calendar_month", permission: "employees.calendar" },
];

export function EmployeeDetailPage({ me }: { me: MeResponse }) {
  const { id } = useParams<{ id: string }>();
  const employee = useQuery({ queryKey: ["employee", id], queryFn: () => api.get<EmployeeDetail>(`/api/employees/${id}`) });
  const t = useT(messages);
  const c = useT(common);
  const cat = useCatalog();
  const f = useFormat();

  if (employee.isLoading) return <Loading />;
  if (employee.error || !employee.data) return <Alert kind="error">{errorMessage(employee.error)}</Alert>;
  const e = employee.data;
  const sections = SECTIONS.filter((s) => !s.permission || can(me, s.permission));
  const base = `/employees/${e.id}`;
  const subtitle = [e.administrative.jobTitle, e.administrative.department].filter(Boolean).join(" · ");

  return (
    <>
      <Link to="/employees" className="back-link">
        <Icon name="arrow_back" /> {t("employees")}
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
            <dt>{t("employment")}</dt>
            <dd>{cat.option("employmentType", e.administrative.employmentType)}</dd>
          </div>
          <div>
            <dt>{t("lastSignIn")}</dt>
            <dd>{f.when(e.lastLoginAt)}</dd>
          </div>
        </dl>
        {e.isActive ? <span className="chip chip-ok">{c("active")}</span> : <span className="chip chip-muted">{c("off")}</span>}
      </div>

      <div className="employee-layout">
        <nav className="subnav" aria-label={t("sectionsLabel")}>
          {sections.map((s) => (
            <NavLink key={s.path} to={`${base}/${s.path}`}>
              <Icon name={s.icon} />
              {t(s.label)}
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
            {can(me, "equipment.view") && (
              <Route
                path="equipment"
                element={<EquipmentSection employeeId={e.id} canManage={can(me, "equipment.manage")} canManageTypes={can(me, "equipment.types")} />}
              />
            )}
            {can(me, "employees.documents.view") && (
              <Route path="documents" element={<DocumentsSection employeeId={e.id} canManage={can(me, "employees.documents.manage")} />} />
            )}
            {can(me, "employees.calendar") && <Route path="calendar" element={<CalendarSection employeeId={e.id} />} />}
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
  const c = useT(common);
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
      setState({ busy: false, message: { kind: "ok", text: c("saved") } });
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
  const c = useT(common);
  return (
    <Field label={props.label} htmlFor={props.id}>
      <select id={props.id} className="input" value={props.value} disabled={props.disabled} onChange={(e) => props.onChange(e.target.value)}>
        <option value="">{c("none")}</option>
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
  const c = useT(common);
  if (!canEdit) return <div className="caption">{c("viewOnly")}</div>;
  return (
    <div className="row" style={{ marginTop: 4 }}>
      <button className="btn btn-primary" disabled={busy}>
        {busy ? c("saving") : c("save")}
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
  const t = useT(messages);

  function submit(e: FormEvent) {
    e.preventDefault();
    void save(`/api/employees/${employee.id}/personal`, form);
  }

  return (
    <form onSubmit={submit}>
      <h5>{t("sectionPersonal")}</h5>
      <div className="grid-2">
        <TextInput id="p-first" label={t("firstName")} value={form.firstName} onChange={set("firstName")} disabled={d} />
        <TextInput id="p-last" label={t("lastName")} value={form.lastName} onChange={set("lastName")} disabled={d} />
        <TextInput id="p-email" label={t("workEmail")} value={employee.email} onChange={() => {}} disabled hint={t("workEmailHint")} />
        <TextInput id="p-private-email" label={t("privateEmail")} type="email" value={form.privateEmail} onChange={set("privateEmail")} disabled={d} />
        <TextInput id="p-mobile" label={t("mobilePhone")} type="tel" value={form.mobilePhone} onChange={set("mobilePhone")} disabled={d} />
      </div>

      <div className="overline section-title">{t("address")}</div>
      <div className="grid-address">
        <TextInput id="p-street" label={t("street")} value={form.street} onChange={set("street")} disabled={d} />
        <TextInput id="p-number" label={t("houseNumber")} value={form.houseNumber} onChange={set("houseNumber")} disabled={d} />
        <TextInput id="p-postal" label={t("postalCode")} value={form.postalCode} onChange={set("postalCode")} disabled={d} />
        <TextInput id="p-city" label={t("city")} value={form.city} onChange={set("city")} disabled={d} />
        <TextInput id="p-country" label={t("country")} value={form.country} onChange={set("country")} disabled={d} />
      </div>

      <div className="overline section-title">{t("emergency")}</div>
      <div className="grid-2">
        <TextInput id="p-ice-name" label={t("contactPerson")} value={form.emergencyContactName} onChange={set("emergencyContactName")} disabled={d} />
        <TextInput id="p-ice-phone" label={t("phone")} type="tel" value={form.emergencyContactPhone} onChange={set("emergencyContactPhone")} disabled={d} />
      </div>

      <Field label={t("internalComment")} htmlFor="p-comment" hint={t("internalCommentHint")}>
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
  const t = useT(messages);
  const cat = useCatalog();

  function submit(e: FormEvent) {
    e.preventDefault();
    void save(`/api/employees/${employee.id}/administrative`, form);
  }

  return (
    <>
      <form onSubmit={submit}>
        <h5>{t("sectionAdministrative")}</h5>
        <div className="overline section-title">{t("employment")}</div>
        <div className="grid-2">
          <TextInput id="a-number" label={t("employeeNumber")} value={form.employeeNumber} onChange={set("employeeNumber")} disabled={d} />
          <SelectInput id="a-type" label={t("employmentType")} value={form.employmentType} options={cat.options("employmentType")} onChange={set("employmentType")} disabled={d} />
          <TextInput id="a-job" label={t("jobTitle")} value={form.jobTitle} onChange={set("jobTitle")} disabled={d} />
          <TextInput id="a-dept" label={t("department")} value={form.department} onChange={set("department")} disabled={d} />
          <TextInput id="a-start" label={t("startDate")} type="date" value={form.startDate ?? ""} onChange={set("startDate")} disabled={d} />
          <TextInput id="a-end" label={t("endDate")} type="date" value={form.endDate ?? ""} onChange={set("endDate")} disabled={d} hint={t("endDateHint")} />
          <Field label={t("hoursPerWeek")} htmlFor="a-hours">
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
          <SelectInput id="a-lang" label={t("language")} value={form.language} options={cat.options("language")} onChange={set("language")} disabled={d} />
        </div>

        <div className="overline section-title">{t("payrollTitle")}</div>
        <div className="grid-2">
          <TextInput
            id="a-payroll-internal"
            label={t("payrollInternal")}
            value={form.payrollInternalNumber}
            onChange={set("payrollInternalNumber")}
            disabled={d}
            hint={t("payrollInternalHint")}
          />
          <TextInput
            id="a-payroll-contract"
            label={t("payrollContract")}
            value={form.payrollContractNumber}
            onChange={set("payrollContractNumber")}
            disabled={d}
            hint={t("payrollContractHint")}
          />
        </div>
        <div className="overline section-title">{t("identity")}</div>
        <div className="grid-2">
          <TextInput id="a-nat" label={t("nationality")} value={form.nationality} onChange={set("nationality")} disabled={d} />
          <SelectInput id="a-gender" label={t("gender")} value={form.gender} options={cat.options("gender")} onChange={set("gender")} disabled={d} />
          <TextInput id="a-birth" label={t("birthDate")} type="date" value={form.birthDate ?? ""} onChange={set("birthDate")} disabled={d} />
          <TextInput id="a-birthplace" label={t("birthPlace")} value={form.birthPlace} onChange={set("birthPlace")} disabled={d} />
          <SelectInput id="a-marital" label={t("maritalStatus")} value={form.maritalStatus} options={cat.options("maritalStatus")} onChange={set("maritalStatus")} disabled={d} />
          <TextInput id="a-idexp" label={t("idCardExpiry")} type="date" value={form.idCardExpiry ?? ""} onChange={set("idCardExpiry")} disabled={d} />
          <TextInput id="a-bic" label={t("bic")} value={form.bic} onChange={set("bic")} disabled={d} placeholder="GEBABEBB" />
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
  const t = useT(messages);
  const c = useT(common);

  const nnInvalid = form.nationalNumber !== "" && !isValidNationalNumber(form.nationalNumber);
  const ibanInvalid = form.iban !== "" && !isValidIban(form.iban);

  if (!canSensitive) {
    const shown = (set: boolean) => (set ? <span className="chip">{t("filledIn")}</span> : <span className="empty">{c("none")}</span>);
    return (
      <div>
        <h5>
          <Icon name="lock" /> {t("sensitiveData")}
        </h5>
        <p className="muted small">{t("noSensitivePermission")}</p>
        <dl className="facts">
          <dt>{t("nationalNumber")}</dt>
          <dd>{shown(employee.sensitiveSet.nationalNumber)}</dd>
          <dt>{t("idCardNumber")}</dt>
          <dd>{shown(employee.sensitiveSet.idCardNumber)}</dd>
          <dt>{t("iban")}</dt>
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
        <Icon name="lock" /> {t("sensitiveData")}
      </h5>
      <p className="muted small">{t("sensitiveStored")}</p>
      <div className="grid-2">
        <TextInput
          id="s-nn"
          label={t("nationalNumber")}
          value={form.nationalNumber}
          onChange={(v) => setForm({ ...form, nationalNumber: v })}
          hint={nnInvalid ? <span className="error-text">{t("nationalNumberInvalid")}</span> : form.nationalNumber ? formatNationalNumber(form.nationalNumber) : t("nationalNumberHint")}
        />
        <TextInput id="s-id" label={t("idCardNumber")} value={form.idCardNumber} onChange={(v) => setForm({ ...form, idCardNumber: v })} />
        <TextInput
          id="s-iban"
          label={t("iban")}
          value={form.iban}
          onChange={(v) => setForm({ ...form, iban: v })}
          placeholder="BE00 0000 0000 0000"
          hint={ibanInvalid ? <span className="error-text">{t("ibanInvalid")}</span> : undefined}
        />
      </div>
      <SaveBar busy={busy} message={message} canEdit />
    </form>
  );
}

// ---------------------------------------------------------------------------
// Counters
// ---------------------------------------------------------------------------

function CountersSection({ employeeId, canManage }: { employeeId: string; canManage: boolean }) {
  const [year, setYear] = useState(() => new Date().getFullYear());
  const counters = useQuery({
    queryKey: ["counters", employeeId, year],
    queryFn: () => api.get<CounterDto[]>(`/api/employees/${employeeId}/counters?year=${year}`),
  });
  const [editing, setEditing] = useState<CounterDto | null>(null);
  const t = useT(messages);
  const c = useT(common);
  const cat = useCatalog();
  const f = useFormat();
  const fmt = (n: number) => f.number(n, 2);
  const amount = useLeaveAmount();
  const locale = useLocale();
  const monthShort = (m: string) => {
    const [y, mo] = m.split("-").map(Number);
    return new Date(Date.UTC(y!, mo! - 1, 1)).toLocaleDateString(locale, { month: "short", timeZone: "UTC" });
  };

  return (
    <>
      <div className="card-header">
        <div>
          <h5 style={{ margin: 0 }}>{t("sectionCounters")}</h5>
          <div className="muted small">
            {t("countersIntro")} {canManage ? `${t("countersSetStart")} ` : ""}
            {t("countersLater")}
          </div>
        </div>
        <div className="year-switch">
          <button className="btn btn-ghost" aria-label={t("previousYear")} onClick={() => setYear(year - 1)}>
            <Icon name="chevron_left" />
          </button>
          <b>{year}</b>
          <button className="btn btn-ghost" aria-label={t("nextYear")} onClick={() => setYear(year + 1)}>
            <Icon name="chevron_right" />
          </button>
        </div>
      </div>
      {counters.error && <Alert kind="error">{errorMessage(counters.error)}</Alert>}
      {counters.isLoading ? (
        <div className="muted">{c("loading")}</div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{t("counter")}</th>
                <th className="hide-mobile">{t("payrollCode")}</th>
                <th className="num">{t("start")}</th>
                <th className="num" title={t("earnedTitle")}>{t("earned")}</th>
                <th className="num hide-mobile">{t("requested")}</th>
                <th className="num hide-mobile">{t("approved")}</th>
                <th className="num">{t("remaining")}</th>
                <th>{t("unit")}</th>
              </tr>
            </thead>
            <tbody>
              {counters.data?.map((x) => (
                <tr key={x.type} className={canManage ? "clickable" : undefined} onClick={() => canManage && setEditing(x)}>
                  <td>{cat.counter(x.type, x.label)}</td>
                  <td className="hide-mobile">
                    {x.payrollCode ? (
                      <code>{x.payrollCode}</code>
                    ) : (
                      <span className="chip chip-muted" title={t("countsAsWorkTitle", { code: PAYROLL_CODES_WORKED.day })}>
                        {t("countsAsWork")}
                      </span>
                    )}
                  </td>
                  <td className="num">{fmt(x.openingBalance)}</td>
                  <td className="num">{x.earned + x.accrued > 0 ? `+${fmt(x.earned + x.accrued)}` : fmt(x.earned + x.accrued)}</td>
                  <td className="num hide-mobile">{fmt(x.requested)}</td>
                  <td className="num hide-mobile">{fmt(x.approved)}</td>
                  <td className="num">
                    <b>{fmt(x.remaining)}</b>
                  </td>
                  <td>{cat.option("counterUnit", x.unit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {counters.data
        ?.filter((x) => x.holidaysLinked === false)
        .map((x) => (
          <Alert key={x.type} kind="info">
            {t("noHolidayTemplate", { year })}
          </Alert>
        ))}
      {counters.data
        ?.filter((x) => x.earnedDays?.length)
        .map((x) => (
          <p key={x.type} className="caption" style={{ marginTop: 8 }}>
            {t("earnedDaysNote", {
              counter: cat.counter(x.type, x.label),
              n: `+${x.earnedDays!.length}`,
              days: x.earnedDays!.map((d) => `${f.date(d.date)} ${d.name}`).join(", "),
            })}
          </p>
        ))}
      {counters.data
        ?.filter((x) => x.accrued !== 0)
        .map((x) => (
          <p key={`acc-${x.type}`} className="caption" style={{ marginTop: 8 }}>
            {t("accruedNote", {
              counter: cat.counter(x.type, x.label),
              n: `+${fmt(x.accrued)}`,
              months: x.accruedMonths.map(monthShort).join(", "),
            })}
          </p>
        ))}
      {counters.data
        ?.filter((x) => x.locked > 0)
        .map((x) => (
          <p key={`lock-${x.type}`} className="caption" style={{ marginTop: 4 }}>
            {t("lockedNote", {
              counter: cat.counter(x.type, x.label),
              n: amount(x.locked, x.unit),
              next: amount(x.nextRelease?.amount ?? 0, x.unit),
              date: x.nextRelease ? f.date(x.nextRelease.date) : "",
              year,
            })}
          </p>
        ))}
      {editing && <StartBalanceDialog employeeId={employeeId} counter={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function StartBalanceDialog({ employeeId, counter, onClose }: { employeeId: string; counter: CounterDto; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [value, setValue] = useState(String(counter.openingBalance));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const parsed = Number(value.trim().replace(",", "."));
  const valid = value.trim() !== "" && Number.isFinite(parsed);
  const t = useT(messages);
  const c = useT(common);
  const cat = useCatalog();

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api.put(`/api/employees/${employeeId}/counters/${counter.type}/${counter.year}`, { openingBalance: parsed });
      await queryClient.invalidateQueries({ queryKey: ["counters", employeeId] });
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  const unit = cat.option("counterUnit", counter.unit).toLowerCase();
  return (
    <Dialog
      title={t("counterDialogTitle", { counter: cat.counter(counter.type, counter.label), year: counter.year })}
      onClose={onClose}
      footer={
        <>
          <span className="spacer" />
          <button className="btn btn-secondary" onClick={onClose}>
            {c("cancel")}
          </button>
          <button className="btn btn-primary" disabled={busy || !valid} onClick={save}>
            {busy ? c("saving") : c("save")}
          </button>
        </>
      }
    >
      {error && <Alert kind="error">{error}</Alert>}
      <TextInput
        id="c-open"
        label={t("startBalance", { unit })}
        value={value}
        onChange={setValue}
        hint={
          counter.payrollCode
            ? t("startBalanceHint", { year: counter.year, code: counter.payrollCode })
            : t("startBalanceHintWork", { year: counter.year, code: PAYROLL_CODES_WORKED.day })
        }
      />
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Documents
// ---------------------------------------------------------------------------

/** The stored value stays English (it is saved with the document); the label is translated. */
const DOCUMENT_CATEGORIES: { value: string; label: Key }[] = [
  { value: "Contract", label: "catContract" },
  { value: "Contract amendment", label: "catContractAmendment" },
  { value: "Identity document", label: "catIdentity" },
  { value: "Certificate", label: "catCertificate" },
  { value: "Medical", label: "catMedical" },
  { value: "Payroll", label: "catPayroll" },
  { value: "Other", label: "catOther" },
];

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
  const t = useT(messages);
  const c = useT(common);
  const f = useFormat();
  const categoryLabel = (value: string) => {
    const known = DOCUMENT_CATEGORIES.find((x) => x.value === value);
    return known ? t(known.label) : value;
  };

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
      <h5>{t("sectionDocuments")}</h5>
      {canManage && (
        <div className="row upload-row">
          <select className="input" aria-label={t("categoryLabel")} value={category} onChange={(e) => setCategory(e.target.value)} style={{ width: 200 }}>
            {DOCUMENT_CATEGORIES.map((x) => (
              <option key={x.value} value={x.value}>
                {t(x.label)}
              </option>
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
            {busy ? c("uploading") : t("uploadDocument")}
          </button>
          <span className="caption">{c("maxFileSize")}</span>
        </div>
      )}
      {error && <Alert kind="error">{error}</Alert>}
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>{t("document")}</th>
              <th className="hide-mobile">{t("category")}</th>
              <th className="hide-mobile">{t("uploaded")}</th>
              <th className="num hide-mobile">{t("size")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {docs.data?.map((doc) => (
              <tr key={doc.id}>
                <td style={{ wordBreak: "break-word" }}>
                  <a href={`${base}/${doc.id}/download`}>{doc.fileName}</a>
                </td>
                <td className="hide-mobile">{doc.category ? categoryLabel(doc.category) : <span className="empty">{c("none")}</span>}</td>
                <td className="hide-mobile">
                  {f.when(doc.uploadedAt)}
                  {doc.uploadedBy && <div className="caption">{doc.uploadedBy}</div>}
                </td>
                <td className="num hide-mobile">{formatSize(doc.sizeBytes)}</td>
                <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                  <a className="btn btn-ghost" href={`${base}/${doc.id}/download`} title={c("download")} aria-label={t("downloadFile", { name: doc.fileName })}>
                    <Icon name="download" />
                  </a>
                  {canManage && (
                    <button className="btn btn-ghost" onClick={() => setConfirmDelete(doc)} title={c("delete")} aria-label={t("deleteFile", { name: doc.fileName })}>
                      <Icon name="delete_outline" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {docs.data?.length === 0 && (
              <tr>
                <td colSpan={5} className="empty">
                  {t("noDocuments")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {confirmDelete && (
        <Dialog
          title={t("deleteDocument")}
          onClose={() => setConfirmDelete(null)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setConfirmDelete(null)}>
                {c("cancel")}
              </button>
              <button className="btn btn-primary" onClick={() => remove(confirmDelete)}>
                {c("delete")}
              </button>
            </>
          }
        >
          <p>{withBold(t("deleteDocumentConfirm"), confirmDelete.fileName)}</p>
        </Dialog>
      )}
    </>
  );
}
