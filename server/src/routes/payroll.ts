/**
 * Payroll export (`payroll.export`): the month overview with what is still
 * missing per employee, and the export itself as XML or PDF. An export is
 * refused, with every reason per employee, unless every selected employee's
 * month is fully approved and their numbers are filled in.
 */
import { PAYROLL_LIMITS, type PayrollExportSettings, type PayrollOverviewDto } from "@tikklok/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { assertPermission, requirePermission } from "../auth/rbac.js";
import { audit } from "../lib/audit.js";
import { HttpError, badRequest } from "../lib/errors.js";
import { languageOf } from "../lib/messages.js";
import { getSetting, setSetting } from "../lib/settings.js";
import { overviewOf, payrollMonth, refusals, settingsProblem, toPdf, toXml } from "../payroll/export.js";

const Month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "monthInvalid");
const ExportBody = z.object({
  month: Month,
  employeeIds: z.array(z.uuid()).max(PAYROLL_LIMITS.employees),
  format: z.enum(["xml", "pdf"], "pickFromList"),
});
const Digits = z
  .string()
  .trim()
  .max(PAYROLL_LIMITS.numberLength)
  .refine((v) => v === "" || /^\d+$/.test(v), "payrollNumberDigits");
const SettingsBody = z.object({
  officeCode: Digits,
  functionalNumber: Digits,
  costCenterType: z.string().trim().min(1).max(40).default("COSTCENTER"),
});

/** "Export_202612_Demo_Company.xml" */
function fileName(month: string, organization: string, ext: string): string {
  const org = organization.normalize("NFKD").replace(/[^\w-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40) || "TikKlok";
  return `Export_${month.replace("-", "")}_${org}.${ext}`;
}

export const payrollRoutes: FastifyPluginAsync = async (app) => {
  app.get("/api/payroll/overview", { preHandler: requirePermission("payroll.export") }, async (req): Promise<PayrollOverviewDto> => {
    await assertPermission(req.user!.id, "payroll.export");
    const { month } = z.object({ month: Month }).parse(req.query);
    const lang = languageOf(req);
    const [settings, people] = await Promise.all([getSetting("payrollExport"), payrollMonth(month)]);
    return { month, settingsProblem: settingsProblem(lang, settings), employees: people.map((p) => overviewOf(lang, p)) };
  });

  app.post("/api/payroll/export", { preHandler: requirePermission("payroll.export") }, async (req, reply) => {
    await assertPermission(req.user!.id, "payroll.export");
    const body = ExportBody.parse(req.body);
    const ids = [...new Set(body.employeeIds)];
    if (!ids.length) throw badRequest("payrollNoEmployees");
    const lang = languageOf(req);
    const [settings, general, people] = await Promise.all([getSetting("payrollExport"), getSetting("general"), payrollMonth(body.month, ids)]);
    if (people.length !== ids.length) throw badRequest("employeeNotFound");
    const problems = refusals(lang, settings, people);
    if (problems.length) throw new HttpError(409, "payroll_not_ready", "payrollNotReady", undefined, { problems });

    await audit(req, "payroll.exported", { type: "payroll", id: body.month }, { month: body.month, format: body.format, employees: people.map((p) => p.displayName) });
    const name = fileName(body.month, general.organizationName, body.format);
    reply.header("Content-Disposition", `attachment; filename="${name}"`);
    reply.header("Cache-Control", "no-store");
    if (body.format === "xml") return reply.type("application/xml; charset=utf-8").send(toXml(body.month, settings, people));
    return reply.type("application/pdf").send(await toPdf(lang, general.organizationName, body.month, people));
  });

  app.get("/api/payroll/settings", { preHandler: requirePermission("settings.manage") }, async (req): Promise<PayrollExportSettings> => {
    await assertPermission(req.user!.id, "settings.manage");
    return getSetting("payrollExport");
  });

  app.put("/api/payroll/settings", { preHandler: requirePermission("settings.manage") }, async (req) => {
    await assertPermission(req.user!.id, "settings.manage");
    const body = SettingsBody.parse(req.body);
    const before = await getSetting("payrollExport");
    await setSetting("payrollExport", body, req.user!.id);
    await audit(req, "settings.changed", { type: "settings", id: "payrollExport" }, { before, after: body });
    return { ok: true };
  });
};
