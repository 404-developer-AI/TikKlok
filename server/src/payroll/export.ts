/**
 * Payroll export of one month: per employee and planned working day the
 * hours per payroll code, checked for approval, written as the social
 * secretariat's `RegisterTime` XML or as a PDF overview.
 *
 * Rules (see shared/src/payroll.ts): a planned working day is split into its
 * leave per counter code and `0000` for the rest of the planned time (leave on
 * a counter that counts as work, recuperation, stays in `0000`). Overtime and
 * short time only go to the recuperation counter, so every day adds up to the
 * planned hours. Work outside the planning is not exported. A public holiday
 * on a planned weekday is `0450` with that weekday's planned hours.
 */
import {
  COUNTER_LABELS_NL,
  COUNTER_TYPES,
  PAYROLL_CODES,
  blockMinutes,
  datesOfMonth,
  localeOf,
  type PayrollEmployeeDto,
  type PayrollExportSettings,
  type PayrollProblemDto,
  type TimeDayDto,
  type UiLanguage,
} from "@tikklok/shared";
import { inArray, eq } from "drizzle-orm";
import PDFDocument from "pdfkit";
import { db, schema } from "../db/index.js";
import { translate } from "../lib/messages.js";
import { blocksFor, computeDays, loadTimeData, todayLocal } from "../time/model.js";

export interface PayrollLine {
  code: string;
  /** Hours with two decimals. */
  hours: number;
}

export interface PayrollDay {
  date: string;
  lines: PayrollLine[];
}

export interface PayrollEmployee {
  employeeId: string;
  displayName: string;
  department: string;
  internalNumber: string;
  contractNumber: string;
  /** Days that need approval, and how many are approved. */
  days: number;
  approvedDays: number;
  /** Not yet approved days that need it, "YYYY-MM-DD". */
  openDates: string[];
  export: PayrollDay[];
}

const hoursOf = (minutes: number) => Math.round((minutes / 60) * 100) / 100;

/** Days the timesheet asks approval for (same rule as "approve month"). */
function needsApproval(d: TimeDayDto): boolean {
  return d.planned.minutes > 0 || d.workedMinutes > 0 || d.punches.length > 0 || d.leaveMinutes > 0;
}

/** The export lines of one day. */
function exportDay(d: TimeDayDto, holidayMinutes: number): PayrollDay | null {
  if (d.holiday && holidayMinutes > 0) return { date: d.date, lines: [{ code: PAYROLL_CODES.publicHoliday, hours: hoursOf(holidayMinutes) }] };
  if (d.planned.minutes <= 0) return null;
  const byCode = new Map<string, number>();
  for (const l of d.leave) {
    const code = COUNTER_TYPES.find((c) => c.key === l.counterType)?.payrollCode ?? null;
    // A counter without its own code (recuperation) counts as worked time.
    if (code) byCode.set(code, (byCode.get(code) ?? 0) + l.minutes);
  }
  const lines: PayrollLine[] = [...byCode].map(([code, minutes]) => ({ code, hours: hoursOf(minutes) }));
  // The rest of the planned time, so the day adds up to the planned hours exactly.
  const rest = Math.round((hoursOf(d.planned.minutes) - lines.reduce((s, l) => s + l.hours, 0)) * 100) / 100;
  if (rest > 0) lines.push({ code: PAYROLL_CODES.worked, hours: rest });
  return lines.length ? { date: d.date, lines } : null;
}

/** Everything the export screen and the export need for a month. */
export async function payrollMonth(month: string, employeeIds?: string[]): Promise<PayrollEmployee[]> {
  const people = await db
    .select({ e: schema.employees, name: schema.users.displayName })
    .from(schema.employees)
    .innerJoin(schema.users, eq(schema.users.id, schema.employees.userId))
    .where(employeeIds ? inArray(schema.employees.id, employeeIds) : undefined)
    .orderBy(schema.users.displayName);
  if (!people.length) return [];
  const dates = datesOfMonth(month);
  const data = await loadTimeData(
    people.map((p) => p.e.id),
    dates[0]!,
    dates[dates.length - 1]!,
  );
  const today = todayLocal();
  return people.map(({ e, name }) => {
    const d = data.get(e.id)!;
    const days = computeDays(d, dates, today);
    const relevant = days.filter(needsApproval);
    return {
      employeeId: e.id,
      displayName: name,
      department: e.department,
      internalNumber: e.payrollInternalNumber,
      contractNumber: e.payrollContractNumber || "1",
      days: relevant.length,
      approvedDays: relevant.filter((x) => x.approved).length,
      openDates: relevant.filter((x) => !x.approved).map((x) => x.date),
      export: days.map((x) => exportDay(x, x.holiday ? blockMinutes(blocksFor(d.assignments, x.date)) : 0)).filter((x): x is PayrollDay => x !== null),
    };
  });
}

function shortDate(lang: UiLanguage, iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!)).toLocaleDateString(localeOf(lang), { timeZone: "UTC", day: "numeric", month: "numeric" });
}

/** Why an employee cannot be exported for the month (empty = ready). */
export function problemsOf(lang: UiLanguage, p: PayrollEmployee): string[] {
  const out: string[] = [];
  if (!p.internalNumber) out.push(translate(lang, "payrollNoInternalNumber"));
  if (p.openDates.length) {
    const shown = p.openDates.slice(0, 6).map((d) => shortDate(lang, d)).join(", ");
    out.push(
      translate(lang, "payrollNotApproved", {
        n: p.openDates.length,
        dates: p.openDates.length > 6 ? `${shown}, …` : shown,
      }),
    );
  }
  return out;
}

export function settingsProblem(lang: UiLanguage, s: PayrollExportSettings): string | null {
  return s.officeCode && s.functionalNumber ? null : translate(lang, "payrollSettingsMissing");
}

export function overviewOf(lang: UiLanguage, p: PayrollEmployee): PayrollEmployeeDto {
  return {
    employeeId: p.employeeId,
    displayName: p.displayName,
    department: p.department,
    internalNumber: p.internalNumber,
    days: p.days,
    approvedDays: p.approvedDays,
    problems: problemsOf(lang, p),
  };
}

/** Every reason the export is refused, per employee. */
export function refusals(lang: UiLanguage, s: PayrollExportSettings, people: PayrollEmployee[]): PayrollProblemDto[] {
  const out: PayrollProblemDto[] = [];
  const sp = settingsProblem(lang, s);
  if (sp) out.push({ employeeId: null, name: "", message: sp });
  for (const p of people) for (const message of problemsOf(lang, p)) out.push({ employeeId: p.employeeId, name: p.displayName, message });
  return out;
}

// --- XML -----------------------------------------------------------------------

const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function toXml(month: string, s: PayrollExportSettings, people: PayrollEmployee[]): string {
  const dates = datesOfMonth(month);
  const sorted = [...people].sort((a, b) => Number(a.internalNumber) - Number(b.internalNumber) || a.displayName.localeCompare(b.displayName));
  const out: string[] = [];
  out.push('<?xml version="1.0" encoding="utf-8"?>');
  out.push("<RegisterTime>");
  out.push(`  <CreationDate>${todayLocal()}</CreationDate>`);
  out.push("  <DateRange>");
  out.push(`    <From>${dates[0]}</From>`);
  out.push(`    <To>${dates[dates.length - 1]}</To>`);
  out.push("  </DateRange>");
  out.push(`  <CostCenterType>${esc(s.costCenterType || "COSTCENTER")}</CostCenterType>`);
  out.push("  <ContractEntries>");
  for (const p of sorted) {
    out.push("    <ContractEntry>");
    out.push("      <ContractLogicalKey>");
    out.push(`        <OfficeCode>${esc(s.officeCode)}</OfficeCode>`);
    out.push(`        <FunctionalNumber>${esc(s.functionalNumber)}</FunctionalNumber>`);
    out.push(`        <InternalNumber>${esc(p.internalNumber)}</InternalNumber>`);
    out.push(`        <ContractNumber>${esc(p.contractNumber)}</ContractNumber>`);
    out.push("      </ContractLogicalKey>");
    out.push("      <DateEntries>");
    for (const d of p.export) {
      out.push("        <DateEntry>");
      out.push(`          <Date>${d.date}</Date>`);
      out.push("          <Calendars>");
      for (const l of d.lines) {
        out.push("            <Calendar>");
        out.push("              <CombinedSalaryCode>");
        out.push(`                <SalaryCode>${esc(l.code)}</SalaryCode>`);
        out.push("              </CombinedSalaryCode>");
        out.push("              <PaymentCode>0</PaymentCode>");
        out.push(`              <NumberOfHours>${l.hours.toFixed(2)}</NumberOfHours>`);
        out.push("            </Calendar>");
      }
      out.push("          </Calendars>");
      out.push("        </DateEntry>");
    }
    out.push("      </DateEntries>");
    out.push("    </ContractEntry>");
  }
  out.push("  </ContractEntries>");
  out.push("</RegisterTime>");
  // CRLF, no closing newline: the same as the files the social secretariat produces.
  return out.join("\r\n");
}

// --- PDF -----------------------------------------------------------------------

function codeName(lang: UiLanguage, code: string): string {
  if (code === PAYROLL_CODES.worked) return translate(lang, "payrollPdfWorked");
  const c = COUNTER_TYPES.find((x) => x.payrollCode === code);
  if (!c) return code;
  return lang === "nl" ? COUNTER_LABELS_NL[c.key] : c.label;
}

/** A plain overview: one page (or more) per employee with every day and the totals per code. */
export async function toPdf(lang: UiLanguage, organization: string, month: string, people: PayrollEmployee[]): Promise<Buffer> {
  const doc = new PDFDocument({ size: "A4", margin: 48, info: { Title: translate(lang, "payrollPdfTitle", { month }), Creator: "TikKlok" } });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => doc.on("end", () => resolve(Buffer.concat(chunks))));
  const [y, m] = month.split("-").map(Number);
  const monthName = new Date(Date.UTC(y!, m! - 1, 1)).toLocaleDateString(localeOf(lang), { month: "long", year: "numeric", timeZone: "UTC" });
  const left = doc.page.margins.left;
  const col = { date: left, code: left + 150, name: left + 200, hours: left + 420 };
  const width = doc.page.width - left - doc.page.margins.right;
  const fmt = (n: number) => n.toLocaleString(localeOf(lang), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const dayName = (iso: string) => {
    const [yy, mm, dd] = iso.split("-").map(Number);
    return new Date(Date.UTC(yy!, mm! - 1, dd!)).toLocaleDateString(localeOf(lang), { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" });
  };

  people.forEach((p, i) => {
    if (i > 0) doc.addPage();
    doc.font("Helvetica-Bold").fontSize(15).text(translate(lang, "payrollPdfTitle", { month: monthName }), left, doc.page.margins.top);
    doc.font("Helvetica").fontSize(9).fillColor("#555555").text(`${organization} - ${translate(lang, "payrollPdfCreated", { date: shortDate(lang, todayLocal()) })}`);
    doc.moveDown(0.8).fillColor("#000000").font("Helvetica-Bold").fontSize(12).text(p.displayName);
    doc.font("Helvetica").fontSize(9).text(translate(lang, "payrollPdfNumbers", { internal: p.internalNumber, contract: p.contractNumber }));
    doc.moveDown(0.8);

    const header = () => {
      const top = doc.y;
      doc.font("Helvetica-Bold").fontSize(9);
      doc.text(translate(lang, "payrollPdfDate"), col.date, top);
      doc.text(translate(lang, "payrollPdfCode"), col.code, top);
      doc.text(translate(lang, "payrollPdfWhat"), col.name, top);
      doc.text(translate(lang, "payrollPdfHours"), col.hours, top, { width: width - (col.hours - left), align: "right" });
      doc.moveTo(left, doc.y + 2).lineTo(left + width, doc.y + 2).strokeColor("#cccccc").stroke();
      doc.moveDown(0.5).font("Helvetica");
    };
    header();
    const totals = new Map<string, number>();
    for (const d of p.export) {
      d.lines.forEach((l, j) => {
        if (doc.y > doc.page.height - doc.page.margins.bottom - 40) {
          doc.addPage();
          header();
        }
        const top = doc.y;
        if (j === 0) doc.text(dayName(d.date), col.date, top);
        doc.text(l.code, col.code, top);
        doc.text(codeName(lang, l.code), col.name, top, { width: col.hours - col.name - 10 });
        doc.text(fmt(l.hours), col.hours, top, { width: width - (col.hours - left), align: "right" });
        totals.set(l.code, Math.round(((totals.get(l.code) ?? 0) + l.hours) * 100) / 100);
      });
    }
    if (!p.export.length) doc.text(translate(lang, "payrollPdfNothing"), left);

    doc.moveDown(1).font("Helvetica-Bold").fontSize(10).text(translate(lang, "payrollPdfTotals"), left);
    doc.font("Helvetica").fontSize(9).moveDown(0.3);
    for (const [code, hours] of [...totals].sort(([a], [b]) => a.localeCompare(b))) {
      const top = doc.y;
      doc.text(code, col.code, top);
      doc.text(codeName(lang, code), col.name, top, { width: col.hours - col.name - 10 });
      doc.text(fmt(hours), col.hours, top, { width: width - (col.hours - left), align: "right" });
    }
    const all = [...totals.values()].reduce((s, h) => s + h, 0);
    const top = doc.y + 4;
    doc.font("Helvetica-Bold").text(translate(lang, "payrollPdfTotal"), col.name, top);
    doc.text(fmt(Math.round(all * 100) / 100), col.hours, top, { width: width - (col.hours - left), align: "right" });
  });
  doc.end();
  return done;
}
