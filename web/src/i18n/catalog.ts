/**
 * Translations of the lists defined in @tikklok/shared (permissions, built-in
 * roles, option lists, counters, equipment field kinds and icons). The shared
 * lists hold the English text; Dutch lives here. The maps are typed on the
 * shared keys, so a new permission or option without a Dutch text is a type
 * error.
 */
import {
  COUNTER_LABELS_NL,
  COUNTER_TYPES,
  COUNTER_UNITS,
  EMPLOYMENT_TYPES,
  EQUIPMENT_FIELD_KINDS,
  EQUIPMENT_ICONS,
  GENDERS,
  LANGUAGES,
  MARITAL_STATUSES,
  PERMISSIONS,
  type BuiltInRoleKey,
  type CounterTypeKey,
  type PermissionKey,
} from "@tikklok/shared";
import { useLanguage } from "./index";

type Values<L extends readonly { value: string }[]> = L[number]["value"];

const PERMISSIONS_NL: Record<PermissionKey, { label: string; description: string }> = {
  "employees.view": {
    label: "Werknemers bekijken",
    description: "De werknemerslijst, persoonlijke en administratieve gegevens (zonder gevoelige velden) en tellers.",
  },
  "employees.edit": { label: "Werknemers bewerken", description: "Persoonlijke en administratieve gegevens wijzigen." },
  "employees.sensitive": {
    label: "Gevoelige gegevens",
    description: "Rijksregisternummer, identiteitskaartnummer en bankrekening bekijken en wijzigen.",
  },
  "employees.import": {
    label: "Werknemers importeren",
    description: "Mensen importeren uit Microsoft Entra ID. Geïmporteerde mensen krijgen toegang met de rollen die je kiest.",
  },
  "employees.counters": {
    label: "Startsaldo van tellers instellen",
    description: "Het startsaldo van de tellers van een werknemer instellen aan het begin van het jaar.",
  },
  "employees.accruals": {
    label: "Automatische tellerverhogingen beheren",
    description: "Regels instellen die elke maand iets bij een teller van werknemers optellen (bijvoorbeeld één ADV-dag op betaalde inhaalrust), ze opvolgen en een maand ongedaan maken.",
  },
  "employees.calendar": {
    label: "Een Microsoft 365-agenda koppelen",
    description: "De agenda van een werknemer kiezen waarin verlofaanvragen en feestdagen gezet worden.",
  },
  "employees.calendar.holidays": {
    label: "Feestdagen naar agenda's syncen",
    description: "De feestdagen op werkdagen zien die nog niet in de agenda van werknemers staan, en ze toevoegen.",
  },
  "payroll.export": {
    label: "Prestaties exporteren voor de loonverwerking",
    description: "De goedgekeurde prestaties van een maand exporteren voor de werknemers die je kiest, als loon-XML of als PDF.",
  },
  "employees.documents.view": { label: "Documenten bekijken", description: "De documenten van een werknemer bekijken en downloaden." },
  "employees.documents.manage": { label: "Documenten beheren", description: "Documenten van een werknemer uploaden en verwijderen." },
  "equipment.view": {
    label: "Materiaal bekijken",
    description: "Het materiaal dat een werknemer in gebruik heeft of teruggaf, met de bestanden.",
  },
  "equipment.manage": {
    label: "Materiaal beheren",
    description: "Materiaal van een werknemer uitgeven, wijzigen en terugnemen, en bestanden zoals facturen uploaden.",
  },
  "equipment.types": {
    label: "Materiaaltypes beheren",
    description: "Materiaaltypes (auto, gsm, ...) aanmaken en hun velden kiezen.",
  },
  "planning.view": {
    label: "Planning bekijken",
    description: "Werkroostertemplates, feestdagentemplates en welke werknemers ze volgen.",
  },
  "planning.manage": {
    label: "Planning beheren",
    description: "Rooster- en feestdagentemplates maken en wijzigen, feestdagen ophalen en templates aan werknemers koppelen.",
  },
  "time.clock": {
    label: "De tikklok gebruiken",
    description: "In- en uittikken, je eigen uren zien en je eigen berekende start- en eindtijd corrigeren.",
  },
  "time.view": { label: "Uren bekijken", description: "De maanduren van elke werknemer: planning, kloktijden en berekende tijden." },
  "time.edit": { label: "Uren corrigeren", description: "De berekende start, het einde en de pauze van elke werknemer corrigeren voor goedkeuring." },
  "time.approve": { label: "Uren goedkeuren", description: "Dagen of een hele maand van een werknemer goedkeuren, en goedgekeurde dagen heropenen." },
  "leave.request": {
    label: "Verlof aanvragen",
    description: "Verlof aanvragen op je eigen tellers, je eigen tellers en aanvragen zien, en vragen om goedgekeurd verlof te annuleren.",
  },
  "leave.view": { label: "Verlof bekijken", description: "De verlofaanvragen van elke werknemer." },
  "leave.approve": {
    label: "Verlof goedkeuren",
    description: "Verlofaanvragen en annuleringen van andere werknemers goedkeuren of weigeren.",
  },
  "leave.edit": {
    label: "Verlof op een dag wijzigen",
    description: "Verlof op een dag van een andere werknemer toevoegen, wijzigen of verwijderen in de prestaties, bijvoorbeeld ziekte.",
  },
  "users.view": { label: "Gebruikers bekijken", description: "De gebruikerslijst en de rollen van elke gebruiker." },
  "users.manage": { label: "Gebruikers beheren", description: "Gebruikers rollen geven en hun toegang aan- of uitzetten." },
  "roles.manage": { label: "Rollen beheren", description: "Eigen rollen aanmaken, wijzigen en verwijderen." },
  "audit.view": { label: "Auditlog bekijken", description: "Wie wat deed en wanneer." },
  "security.view": {
    label: "IP-blokkering bekijken",
    description: "Verdachte IP-adressen die de server opmerkte, en de lijst met geblokkeerde en toegelaten adressen.",
  },
  "security.manage": {
    label: "IP-blokkering beheren",
    description: "Verdachte IP-adressen blokkeren, toelaten of negeren, regels toevoegen en verwijderen, en de detectie-instellingen wijzigen.",
  },
  "settings.manage": { label: "Instellingen beheren", description: "Organisatiegegevens en aanmelden met Microsoft Entra ID." },
};

type PermissionGroup = (typeof PERMISSIONS)[number]["group"];
const GROUPS_NL: Record<PermissionGroup, string> = {
  Employees: "Werknemers",
  Planning: "Planning",
  Time: "Prestaties",
  Leave: "Verlof",
  Administration: "Beheer",
};

const ROLES_NL: Record<BuiltInRoleKey, { name: string; description: string }> = {
  admin: { name: "Admin", description: "Elke permissie, ook instellingen en rollen." },
  employer: { name: "Werkgever", description: "Leidt het bedrijf: ziet alle werknemers en keurt hun aanvragen goed." },
  hr: { name: "HR", description: "Doet de personeelsadministratie voor alle werknemers." },
  employee: { name: "Werknemer", description: "Eigen tijdsregistratie, eigen verlofaanvragen en eigen profiel." },
};

const OPTIONS_NL = {
  employmentType: {
    permanent: "Vaste werknemer",
    fixed_term: "Werknemer met contract van bepaalde duur",
    student: "Student",
    interim: "Uitzendkracht",
    intern: "Stagiair",
    self_employed: "Zelfstandige",
    other: "Andere",
  } satisfies Record<Values<typeof EMPLOYMENT_TYPES>, string>,
  language: { nl: "Nederlands", fr: "Frans", de: "Duits", en: "Engels" } satisfies Record<Values<typeof LANGUAGES>, string>,
  gender: { female: "Vrouw", male: "Man", x: "X" } satisfies Record<Values<typeof GENDERS>, string>,
  maritalStatus: {
    single: "Alleenstaand",
    married: "Gehuwd",
    cohabiting: "Wettelijk samenwonend",
    divorced: "Gescheiden",
    widowed: "Weduwe of weduwnaar",
  } satisfies Record<Values<typeof MARITAL_STATUSES>, string>,
  counterUnit: { hours: "Uren", days: "Dagen" } satisfies Record<Values<typeof COUNTER_UNITS>, string>,
  equipmentFieldKind: {
    text: "Tekst",
    longtext: "Lange tekst",
    number: "Getal",
    date: "Datum",
    files: "Bestanden",
  } satisfies Record<Values<typeof EQUIPMENT_FIELD_KINDS>, string>,
  equipmentIcon: {
    directions_car: "Auto",
    smartphone: "Gsm",
    laptop: "Laptop",
    tablet: "Tablet",
    headset_mic: "Headset",
    checkroom: "Kleding",
    construction: "Gereedschap",
    key: "Sleutel",
    credit_card: "Kaart",
    devices: "Toestel",
    inventory_2: "Andere",
  } satisfies Record<Values<typeof EQUIPMENT_ICONS>, string>,
};

const OPTION_LISTS = {
  employmentType: EMPLOYMENT_TYPES,
  language: LANGUAGES,
  gender: GENDERS,
  maritalStatus: MARITAL_STATUSES,
  counterUnit: COUNTER_UNITS,
  equipmentFieldKind: EQUIPMENT_FIELD_KINDS,
  equipmentIcon: EQUIPMENT_ICONS,
} as const;

export type OptionList = keyof typeof OPTION_LISTS;

const COUNTERS_NL: Record<CounterTypeKey, string> = COUNTER_LABELS_NL;

/** Translated labels of the shared lists, in the current language. */
export function useCatalog() {
  const nl = useLanguage() === "nl";
  return {
    permission(key: string): { label: string; description: string } {
      const p = PERMISSIONS.find((x) => x.key === key);
      if (!p) return { label: key, description: "" };
      return nl ? PERMISSIONS_NL[p.key] : { label: p.label, description: p.description };
    },
    group(group: string): string {
      return nl ? (GROUPS_NL[group as PermissionGroup] ?? group) : group;
    },
    /** Name and description of a role; built-in roles are translated, custom roles keep what the admin typed. */
    role(r: { builtInKey: string | null; name: string; description?: string | null }): { name: string; description: string } {
      const builtIn = nl && r.builtInKey ? ROLES_NL[r.builtInKey as BuiltInRoleKey] : undefined;
      return builtIn ?? { name: r.name, description: r.description ?? "" };
    },
    /** Options for a <select>, translated. */
    options(list: OptionList): { value: string; label: string }[] {
      const map = OPTIONS_NL[list] as Record<string, string>;
      return OPTION_LISTS[list].map((o) => ({ value: o.value, label: nl ? (map[o.value] ?? o.label) : o.label }));
    },
    /** The label of one option, or "—" when empty or unknown. */
    option(list: OptionList, value: string | null | undefined): string {
      const o = OPTION_LISTS[list].find((x) => x.value === value);
      if (!o) return "—";
      return nl ? ((OPTIONS_NL[list] as Record<string, string>)[o.value] ?? o.label) : o.label;
    },
    counter(key: string, fallback: string): string {
      const c = COUNTER_TYPES.find((x) => x.key === key);
      if (!c) return fallback;
      return nl ? COUNTERS_NL[c.key] : c.label;
    },
  };
}
