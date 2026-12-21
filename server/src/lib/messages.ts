/**
 * Every message the server sends to a user, in each UI language. Throw
 * `HttpError` helpers from lib/errors.ts with a key from here; zod schemas
 * use a key as their custom message. The error handler translates to the
 * language of the request (`languageOf`).
 */
import { DEFAULT_UI_LANGUAGE, defineMessages, interpolate, isUiLanguage, type UiLanguage } from "@tikklok/shared";
import type { FastifyRequest } from "fastify";
import { IP_BLOCKING_LIMITS as IPL } from "@tikklok/shared";

export const serverMessages = defineMessages({
  en: {
    // General
    csrf: "Missing request header. Reload the page and try again.",
    internal: "Something went wrong on the server. Try again; if it keeps failing, check the server log.",
    notFound: "Not found.",
    unauthorized: "Sign in to continue.",
    forbidden: "You do not have permission for this action.",
    invalidValue: "The value of {field} is not valid.",
    invalidInput: "The input is not valid.",
    // Validation (zod custom messages)
    pickFromList: "Pick a value from the list.",
    endBeforeStart: "The end date is before the start date.",
    nationalNumberInvalid: "This national register number is not valid.",
    ibanInvalid: "This IBAN is not valid.",
    counterUnknown: "This counter does not exist.",
    typeNameRequired: "Give the equipment type a name.",
    pickIcon: "Pick an icon from the list.",
    fieldNameRequired: "Every field needs a name.",
    pickFieldKind: "Pick a field type from the list.",
    returnBeforeHandout: "The return date is before the hand-out date.",
    passwordTooShort: "Use at least {min} characters.",
    // Sign-in and setup
    localDisabled: "Sign-in with a password is turned off. Use Sign in with Microsoft.",
    wrongCredentials: "The e-mail address or password is not correct.",
    accountOff: "This account is turned off. Contact your administrator.",
    badSetupToken: "The setup token is not correct. Run `sudo tikklok setup-token` on the server.",
    noSetupToken: "No setup token is configured. Run the installer again.",
    setupDone: "Setup is already done. Sign in instead.",
    // Microsoft Entra ID and Graph
    entraNotConfigured: "Connect Microsoft Entra ID under Settings first.",
    graphForbidden:
      "Microsoft Graph refused the request. Give the app registration the application permission User.Read.All and grant admin consent.",
    graphNotFound: "This user no longer exists in Entra ID.",
    graphError: "Microsoft Graph answered {status}. Try again later.",
    tenantIdInvalid: "Tenant ID must be the directory (tenant) GUID from Entra ID.",
    clientIdInvalid: "Client ID must be the application (client) GUID from Entra ID.",
    clientSecretMissing: "Enter the client secret.",
    entraBeforePasswordOff: "Turn on Microsoft sign-in before you turn off password sign-in.",
    testGuids: "Tenant ID and client ID must both be GUIDs.",
    testOk: "Microsoft accepted the tenant, client ID and secret.",
    testRefused: "Microsoft refused the request: {message}",
    // Users and roles
    roleUnknown: "One of the roles does not exist.",
    adminRoleOnlyByAdmin: "Only an admin gives the Admin role.",
    roleNotHeld: "You cannot give a role with permissions you do not hold yourself.",
    lastAdmin: "This would leave no active admin. Give another user the Admin role first.",
    userNotFound: "User not found.",
    adminOnlyChangesAdmin: "Only an admin changes an admin.",
    cannotTurnOffSelf: "You cannot turn off your own account.",
    adminRoleOnlyRemovedByAdmin: "Only an admin removes the Admin role.",
    unknownPermissions: "Unknown permissions: {list}",
    permissionsNeedOthers: "These permissions need another permission turned on as well: {list}",
    roleWithUnheldPermissions: "You cannot create or change a role with permissions you do not hold.",
    roleNameTaken: "A role with this name already exists.",
    roleNotFound: "Role not found.",
    builtInRoleNoChange: "Built-in roles cannot be changed. Copy the role instead.",
    builtInRoleNoDelete: "Built-in roles cannot be deleted.",
    roleInUse: "Remove this role from its users first.",
    // Employees and documents
    employeeNotFound: "Employee not found.",
    chooseFile: "Choose a file to upload.",
    fileEmpty: "The file is empty.",
    documentNotFound: "Document not found.",
    importAccountDisabled: "{name}: the account is disabled in Entra ID.",
    importEmailTaken: "{name}: the e-mail address belongs to another Entra account.",
    importAlreadyEmployee: "{name}: already an employee.",
    // Equipment
    equipmentTypeNotFound: "Equipment type not found.",
    equipmentNotFound: "Equipment not found.",
    fieldTwice: "A field appears twice.",
    fieldKindFixed: 'The type of the field "{field}" cannot change. Add a new field instead.',
    fieldNumber: '"{field}" must be a number.',
    fieldDate: '"{field}" must be a date.',
    fieldTooLong: '"{field}" is longer than {max} characters.',
    fieldRequired: 'Fill in "{field}".',
    typeInUse: "Employees have equipment of this type. Turn the type off instead, so it cannot be handed out any more.",
    typeOff: "This equipment type is turned off. Pick another type or turn it on again.",
    noFilesField: "This field does not take files.",
    fileNotFound: "File not found.",
    // IP blocking
    ipInvalid: "This is not a valid IPv4 or IPv6 address.",
    ipProtected: "This address can never be blocked: it is the server itself or the reverse proxy. Blocking it would block everyone.",
    ipOwn: "This is the address you are using now. Blocking it would lock you out. Do it from another network if you are sure.",
    ipKnownLogins: "Someone has signed in successfully from this address before. It may be an office or a home connection. Confirm to block it anyway.",
    proposalDecided: "Someone already decided on this proposal. Reload the page.",
    thresholdRange: `Use a number from ${IPL.threshold.min} to ${IPL.threshold.max}.`,
    windowRange: `Use a number of minutes from ${IPL.windowMinutes.min} to ${IPL.windowMinutes.max}.`,
    autoBlockRange: `Use a number of hours from ${IPL.autoBlockHours.min} to ${IPL.autoBlockHours.max}.`,
    scannerPathsTooLong: `The list of scanner paths is longer than ${IPL.scannerPathsLength} characters. Remove some entries.`,
    // Planning
    dateInvalid: "Use a date in the form YYYY-MM-DD.",
    yearRange: "Use a year from 2000 to 2100.",
    timeInvalid: "Use a time in the form HH:MM, for example 08:30.",
    tooManyBlocks: "A day has at most 4 time blocks.",
    templateNameRequired: "Give the template a name.",
    holidayNameRequired: "Every public holiday needs a name.",
    pickEmployees: "Pick at least one employee.",
    blockEndBeforeStart: "The block {start}–{end} ends before it starts.",
    blocksOverlap: "Two time blocks on the same day overlap. Leave a gap for the break.",
    holidayOutsideYear: "{date} is not in {year}. Use dates of the template's year.",
    holidayTwice: "{date} appears twice.",
    holidaySyncFailed: "The public holiday service could not be reached. Try again later, or add the holidays by hand.",
    templateNotFound: "Template not found.",
    templateInUse: "Employees are linked to this template. Link them to another template first.",
    holidayYearLinked: "Employees are linked to this template for its year. Make a new template for another year.",
    // Time clock and hours
    monthInvalid: "Use a month in the form YYYY-MM.",
    breakRange: "Use a break of 0 to 240 minutes.",
    notAnEmployee: "Your account is not linked to an employee, so there is no time clock. Ask HR to import you as an employee.",
    clockStateChanged: "You were already clocked in or out, for example in another window. The clock shows the current state now.",
    breakQuestion: "You worked longer than planned for this half day. Did you take a break?",
    dayApproved: "This day is approved and can no longer change. Ask HR to reopen it.",
    endBeforeStartTime: "The end time is before the start time.",
    dayInFuture: "This day has not happened yet.",
    approveOwn: "You cannot approve your own hours. Someone else with this permission does that.",
  },
  nl: {
    csrf: "Er ontbreekt een header in de aanvraag. Laad de pagina opnieuw en probeer het nog eens.",
    internal: "Er ging iets mis op de server. Probeer het opnieuw; lukt het blijvend niet, bekijk dan het serverlog.",
    notFound: "Niet gevonden.",
    unauthorized: "Meld je aan om verder te gaan.",
    forbidden: "Je hebt geen permissie voor deze actie.",
    invalidValue: "De waarde van {field} is niet geldig.",
    invalidInput: "De invoer is niet geldig.",
    pickFromList: "Kies een waarde uit de lijst.",
    endBeforeStart: "De einddatum ligt voor de begindatum.",
    nationalNumberInvalid: "Dit rijksregisternummer is niet geldig.",
    ibanInvalid: "Dit IBAN-nummer is niet geldig.",
    counterUnknown: "Deze teller bestaat niet.",
    typeNameRequired: "Geef het materiaaltype een naam.",
    pickIcon: "Kies een icoon uit de lijst.",
    fieldNameRequired: "Elk veld heeft een naam nodig.",
    pickFieldKind: "Kies een veldtype uit de lijst.",
    returnBeforeHandout: "De teruggavedatum ligt voor de uitgiftedatum.",
    passwordTooShort: "Gebruik minstens {min} tekens.",
    localDisabled: "Aanmelden met een wachtwoord staat uit. Gebruik Aanmelden met Microsoft.",
    wrongCredentials: "Het e-mailadres of wachtwoord klopt niet.",
    accountOff: "Dit account staat uit. Neem contact op met je beheerder.",
    badSetupToken: "Het installatietoken klopt niet. Voer `sudo tikklok setup-token` uit op de server.",
    noSetupToken: "Er is geen installatietoken ingesteld. Voer het installatieprogramma opnieuw uit.",
    setupDone: "De installatie is al gebeurd. Meld je aan.",
    entraNotConfigured: "Koppel eerst Microsoft Entra ID onder Instellingen.",
    graphForbidden:
      "Microsoft Graph weigerde de aanvraag. Geef de app-registratie de toepassingsmachtiging User.Read.All en verleen beheerderstoestemming.",
    graphNotFound: "Deze gebruiker bestaat niet meer in Entra ID.",
    graphError: "Microsoft Graph antwoordde {status}. Probeer het later opnieuw.",
    tenantIdInvalid: "De tenant-ID moet de GUID van de directory (tenant) uit Entra ID zijn.",
    clientIdInvalid: "De client-ID moet de GUID van de toepassing (client) uit Entra ID zijn.",
    clientSecretMissing: "Vul het clientgeheim in.",
    entraBeforePasswordOff: "Zet aanmelden met Microsoft aan voordat je aanmelden met een wachtwoord uitzet.",
    testGuids: "Tenant-ID en client-ID moeten allebei GUID's zijn.",
    testOk: "Microsoft aanvaardde de tenant, de client-ID en het geheim.",
    testRefused: "Microsoft weigerde de aanvraag: {message}",
    roleUnknown: "Een van de rollen bestaat niet.",
    adminRoleOnlyByAdmin: "Alleen een admin kan de rol Admin geven.",
    roleNotHeld: "Je kan geen rol geven met permissies die je zelf niet hebt.",
    lastAdmin: "Dan blijft er geen actieve admin over. Geef eerst een andere gebruiker de rol Admin.",
    userNotFound: "Gebruiker niet gevonden.",
    adminOnlyChangesAdmin: "Alleen een admin kan een admin wijzigen.",
    cannotTurnOffSelf: "Je kan je eigen account niet uitzetten.",
    adminRoleOnlyRemovedByAdmin: "Alleen een admin kan de rol Admin weghalen.",
    unknownPermissions: "Onbekende permissies: {list}",
    permissionsNeedOthers: "Deze permissies hebben nog een andere permissie nodig: {list}",
    roleWithUnheldPermissions: "Je kan geen rol aanmaken of wijzigen met permissies die je zelf niet hebt.",
    roleNameTaken: "Er bestaat al een rol met deze naam.",
    roleNotFound: "Rol niet gevonden.",
    builtInRoleNoChange: "Ingebouwde rollen kan je niet wijzigen. Kopieer de rol.",
    builtInRoleNoDelete: "Ingebouwde rollen kan je niet verwijderen.",
    roleInUse: "Haal deze rol eerst weg bij de gebruikers die ze hebben.",
    employeeNotFound: "Werknemer niet gevonden.",
    chooseFile: "Kies een bestand om te uploaden.",
    fileEmpty: "Het bestand is leeg.",
    documentNotFound: "Document niet gevonden.",
    importAccountDisabled: "{name}: het account staat uit in Entra ID.",
    importEmailTaken: "{name}: het e-mailadres hoort bij een ander Entra-account.",
    importAlreadyEmployee: "{name}: is al werknemer.",
    equipmentTypeNotFound: "Materiaaltype niet gevonden.",
    equipmentNotFound: "Materiaal niet gevonden.",
    fieldTwice: "Een veld komt twee keer voor.",
    fieldKindFixed: 'Het type van het veld "{field}" kan niet veranderen. Voeg een nieuw veld toe.',
    fieldNumber: '"{field}" moet een getal zijn.',
    fieldDate: '"{field}" moet een datum zijn.',
    fieldTooLong: '"{field}" is langer dan {max} tekens.',
    fieldRequired: 'Vul "{field}" in.',
    typeInUse: "Werknemers hebben materiaal van dit type. Zet het type uit, dan kan het niet meer uitgegeven worden.",
    typeOff: "Dit materiaaltype staat uit. Kies een ander type of zet het weer aan.",
    noFilesField: "Dit veld neemt geen bestanden.",
    fileNotFound: "Bestand niet gevonden.",
    // IP-blokkering
    ipInvalid: "Dit is geen geldig IPv4- of IPv6-adres.",
    ipProtected: "Dit adres kan nooit geblokkeerd worden: het is de server zelf of de reverse proxy. Blokkeren zou iedereen blokkeren.",
    ipOwn: "Dit is het adres dat je nu gebruikt. Blokkeren zou jezelf buitensluiten. Doe het vanaf een ander netwerk als je zeker bent.",
    ipKnownLogins: "Vanaf dit adres heeft al iemand succesvol aangemeld. Het kan een kantoor- of thuisverbinding zijn. Bevestig om het toch te blokkeren.",
    proposalDecided: "Iemand heeft al over dit voorstel beslist. Laad de pagina opnieuw.",
    thresholdRange: `Gebruik een getal van ${IPL.threshold.min} tot ${IPL.threshold.max}.`,
    windowRange: `Gebruik een aantal minuten van ${IPL.windowMinutes.min} tot ${IPL.windowMinutes.max}.`,
    autoBlockRange: `Gebruik een aantal uren van ${IPL.autoBlockHours.min} tot ${IPL.autoBlockHours.max}.`,
    scannerPathsTooLong: `De lijst met scannerpaden is langer dan ${IPL.scannerPathsLength} tekens. Haal er enkele weg.`,
    // Planning
    dateInvalid: "Gebruik een datum als JJJJ-MM-DD.",
    yearRange: "Gebruik een jaar van 2000 tot 2100.",
    timeInvalid: "Gebruik een tijd als UU:MM, bijvoorbeeld 08:30.",
    tooManyBlocks: "Een dag heeft hoogstens 4 tijdsblokken.",
    templateNameRequired: "Geef de template een naam.",
    holidayNameRequired: "Elke feestdag heeft een naam nodig.",
    pickEmployees: "Kies minstens één werknemer.",
    blockEndBeforeStart: "Het blok {start}–{end} eindigt voor het begint.",
    blocksOverlap: "Twee tijdsblokken op dezelfde dag overlappen. Laat ruimte voor de pauze.",
    holidayOutsideYear: "{date} valt niet in {year}. Gebruik datums van het jaar van de template.",
    holidayTwice: "{date} komt twee keer voor.",
    holidaySyncFailed: "De feestdagendienst is niet bereikbaar. Probeer later opnieuw, of voeg de feestdagen zelf toe.",
    templateNotFound: "Template niet gevonden.",
    templateInUse: "Er zijn werknemers aan deze template gekoppeld. Koppel ze eerst aan een andere template.",
    holidayYearLinked: "Er zijn werknemers aan deze template gekoppeld voor dat jaar. Maak een nieuwe template voor een ander jaar.",
    // Tikklok en uren
    monthInvalid: "Gebruik een maand als JJJJ-MM.",
    breakRange: "Gebruik een pauze van 0 tot 240 minuten.",
    notAnEmployee: "Je account is niet aan een werknemer gekoppeld, dus er is geen tikklok. Vraag HR om je als werknemer te importeren.",
    clockStateChanged: "Je was al in- of uitgetikt, bijvoorbeeld in een ander venster. De klok toont nu de juiste stand.",
    breakQuestion: "Je werkte langer dan gepland voor deze halve dag. Heb je pauze genomen?",
    dayApproved: "Deze dag is goedgekeurd en kan niet meer veranderen. Vraag HR om hem te heropenen.",
    endBeforeStartTime: "De eindtijd ligt voor de starttijd.",
    dayInFuture: "Deze dag is nog niet geweest.",
    approveOwn: "Je kan je eigen uren niet goedkeuren. Iemand anders met deze permissie doet dat.",
  },
});

export type MessageKey = keyof (typeof serverMessages)["en"];
export type MessageVars = Record<string, string | number>;

export function isMessageKey(v: string): v is MessageKey {
  return Object.prototype.hasOwnProperty.call(serverMessages.en, v);
}

/** The user's language, else the language the web client sent, else English. */
export function languageOf(req: FastifyRequest | null | undefined): UiLanguage {
  if (req?.user?.language) return req.user.language;
  const header = req?.headers["x-tikklok-language"];
  return isUiLanguage(header) ? header : DEFAULT_UI_LANGUAGE;
}

export function translate(lang: UiLanguage, key: MessageKey, vars?: MessageVars): string {
  return interpolate(serverMessages[lang][key] ?? serverMessages.en[key], vars);
}

/** Shorthand for a message in the language of the request. */
export function tr(req: FastifyRequest | null | undefined, key: MessageKey, vars?: MessageVars): string {
  return translate(languageOf(req), key, vars);
}
