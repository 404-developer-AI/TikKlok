/**
 * Employees: import from Entra ID, personal and administrative data,
 * counters and documents. Only imported people get access to TikKlok.
 */
import {
  COUNTER_TYPES,
  EMPLOYMENT_TYPES,
  GENDERS,
  LANGUAGES,
  MARITAL_STATUSES,
  formatIban,
  isValidIban,
  isValidNationalNumber,
  type CounterDto,
  type DocumentDto,
  type EmployeeDetail,
  type EmployeeListItem,
  type EntraUserDto,
  type ImportResult,
} from "@tikklok/shared";
import { and, desc, eq, sql } from "drizzle-orm";
import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import { z } from "zod";
import { emailOf, getUser, listUsers, tenantId } from "../auth/graph.js";
import { assertPermission, clearAccessCache, getAccess, requirePermission } from "../auth/rbac.js";
import { db, schema } from "../db/index.js";
import { audit } from "../lib/audit.js";
import { holidayReplacementDays } from "../time/model.js";
import { decrypt, encrypt } from "../lib/crypto.js";
import { HttpError, badRequest, notFound } from "../lib/errors.js";
import { tr } from "../lib/messages.js";
import { assertCanGiveRoles } from "./admin.js";

const MAX_DOCUMENT_BYTES = 15 * 1024 * 1024;

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

const text = (max = 200) => z.string().trim().max(max).default("");
const optionalDate = z
  .union([z.iso.date(), z.literal(""), z.null()])
  .default(null)
  .transform((v) => v || null);
const oneOf = (list: readonly { value: string }[]) =>
  z
    .string()
    .default("")
    .refine((v) => v === "" || list.some((i) => i.value === v), "pickFromList");

const IdParams = z.object({ id: z.uuid() });
const SubParams = z.object({ id: z.uuid(), subId: z.uuid() });

const PersonalBody = z.object({
  firstName: text(100),
  lastName: text(100),
  mobilePhone: text(40),
  privateEmail: z.union([z.email().max(200), z.literal("")]).default(""),
  street: text(),
  houseNumber: text(20),
  postalCode: text(20),
  city: text(100),
  country: text(100),
  emergencyContactName: text(100),
  emergencyContactPhone: text(40),
  internalComment: text(4000),
});

const AdministrativeBody = z
  .object({
    employeeNumber: text(50),
    employmentType: oneOf(EMPLOYMENT_TYPES),
    jobTitle: text(100),
    department: text(100),
    startDate: optionalDate,
    endDate: optionalDate,
    weeklyHours: z.number().min(0).max(80).nullable().default(null),
    language: oneOf(LANGUAGES),
    nationality: text(100),
    gender: oneOf(GENDERS),
    birthDate: optionalDate,
    birthPlace: text(100),
    idCardExpiry: optionalDate,
    maritalStatus: oneOf(MARITAL_STATUSES),
    bic: text(11).transform((v) => v.toUpperCase()),
  })
  .refine((v) => !v.startDate || !v.endDate || v.endDate >= v.startDate, {
    message: "endBeforeStart",
    path: ["endDate"],
  });

const SensitiveBody = z.object({
  nationalNumber: text(20).refine((v) => v === "" || isValidNationalNumber(v), "nationalNumberInvalid"),
  idCardNumber: text(30),
  iban: text(42).refine((v) => v === "" || isValidIban(v), "ibanInvalid"),
});

const CounterBody = z.object({
  openingBalance: z.number().min(-10000).max(10000),
});

const CounterParams = z.object({
  id: z.uuid(),
  type: z.enum(COUNTER_TYPES.map((c) => c.key) as [string, ...string[]], "counterUnknown"),
  year: z.coerce.number().int().min(2000).max(2100),
});

const YearQuery = z.object({
  year: z.coerce.number().int().min(2000).max(2100).optional(),
});

const ImportBody = z.object({
  userIds: z.array(z.string().min(1).max(64)).min(1).max(200),
  roleIds: z.array(z.uuid()).max(20),
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type EmployeeRow = typeof schema.employees.$inferSelect;

async function loadEmployee(id: string) {
  const [row] = await db
    .select({ e: schema.employees, u: schema.users })
    .from(schema.employees)
    .innerJoin(schema.users, eq(schema.users.id, schema.employees.userId))
    .where(eq(schema.employees.id, id));
  if (!row) throw notFound("employeeNotFound");
  return row;
}

const dec = (v: string | null) => (v ? decrypt(v) : "");
const enc = (v: string) => (v ? encrypt(v) : null);

function personalOf(e: EmployeeRow) {
  return {
    firstName: e.firstName,
    lastName: e.lastName,
    mobilePhone: e.mobilePhone,
    privateEmail: e.privateEmail,
    street: e.street,
    houseNumber: e.houseNumber,
    postalCode: e.postalCode,
    city: e.city,
    country: e.country,
    emergencyContactName: e.emergencyContactName,
    emergencyContactPhone: e.emergencyContactPhone,
    internalComment: e.internalComment,
  };
}

function administrativeOf(e: EmployeeRow) {
  return {
    employeeNumber: e.employeeNumber,
    employmentType: e.employmentType,
    jobTitle: e.jobTitle,
    department: e.department,
    startDate: e.startDate,
    endDate: e.endDate,
    weeklyHours: e.weeklyHours,
    language: e.language,
    nationality: e.nationality,
    gender: e.gender,
    birthDate: e.birthDate,
    birthPlace: e.birthPlace,
    idCardExpiry: e.idCardExpiry,
    maritalStatus: e.maritalStatus,
    bic: e.bic,
  };
}

/** Lists the keys whose value changed; used so the audit log never holds old values of sensitive fields. */
function changedKeys(before: Record<string, unknown>, after: Record<string, unknown>): string[] {
  return Object.keys(after).filter((k) => JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null));
}

function diff(before: Record<string, unknown>, after: Record<string, unknown>) {
  const keys = changedKeys(before, after);
  return {
    before: Object.fromEntries(keys.map((k) => [k, before[k]])),
    after: Object.fromEntries(keys.map((k) => [k, after[k]])),
  };
}

async function counterDtos(employeeId: string, year: number, rows: (typeof schema.employeeCounters.$inferSelect)[]): Promise<CounterDto[]> {
  // A public holiday on a day off (weekend or no planning) becomes a replacement day.
  const replacementDays = await holidayReplacementDays(employeeId, year);
  return COUNTER_TYPES.map((t) => {
    const openingBalance = rows.find((r) => r.counterType === t.key)?.openingBalance ?? 0;
    const earned = t.key === "paid_public_holiday" ? replacementDays : 0;
    // `requested` and `approved` come from leave requests (planned, roadmap 0.4).
    const requested = 0;
    const approved = 0;
    return {
      type: t.key,
      label: t.label,
      payrollCode: t.payrollCode,
      countsAsWork: t.countsAsWork,
      unit: t.unit,
      year,
      openingBalance,
      earned,
      requested,
      approved,
      remaining: Math.round((openingBalance + earned - approved) * 100) / 100,
    };
  });
}

function contentDisposition(fileName: string): string {
  const ascii = fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

async function actorAccess(req: FastifyRequest) {
  return getAccess(req.user!.id);
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

export const employeeRoutes: FastifyPluginAsync = async (app) => {
  // --- List and detail ----------------------------------------------------

  app.get("/api/employees", { preHandler: requirePermission("employees.view") }, async (): Promise<EmployeeListItem[]> => {
    const rows = await db
      .select({ e: schema.employees, u: schema.users })
      .from(schema.employees)
      .innerJoin(schema.users, eq(schema.users.id, schema.employees.userId))
      .orderBy(schema.users.displayName);
    return rows.map(({ e, u }) => ({
      id: e.id,
      userId: u.id,
      displayName: u.displayName,
      email: u.email,
      jobTitle: e.jobTitle || null,
      department: e.department || null,
      employmentType: e.employmentType || null,
      startDate: e.startDate,
      isActive: u.isActive,
    }));
  });

  app.get("/api/employees/:id", { preHandler: requirePermission("employees.view") }, async (req): Promise<EmployeeDetail> => {
    const { id } = IdParams.parse(req.params);
    const { e, u } = await loadEmployee(id);
    const access = await actorAccess(req);
    const canSensitive = access.permissions.has("employees.sensitive");
    return {
      id: e.id,
      userId: u.id,
      displayName: u.displayName,
      email: u.email,
      isActive: u.isActive,
      linkedToEntra: Boolean(u.entraObjectId),
      lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
      personal: personalOf(e),
      administrative: administrativeOf(e),
      sensitive: canSensitive
        ? { nationalNumber: dec(e.nationalNumberEnc), idCardNumber: dec(e.idCardNumberEnc), iban: dec(e.ibanEnc) }
        : null,
      sensitiveSet: {
        nationalNumber: Boolean(e.nationalNumberEnc),
        idCardNumber: Boolean(e.idCardNumberEnc),
        iban: Boolean(e.ibanEnc),
      },
    };
  });

  app.put("/api/employees/:id/personal", { preHandler: requirePermission("employees.edit") }, async (req) => {
    await assertPermission(req.user!.id, "employees.edit");
    const { id } = IdParams.parse(req.params);
    const body = PersonalBody.parse(req.body);
    const { e } = await loadEmployee(id);
    await db.update(schema.employees).set({ ...body, updatedAt: new Date() }).where(eq(schema.employees.id, id));
    await audit(req, "employee.personal_changed", { type: "employee", id }, diff(personalOf(e), body));
    return { ok: true };
  });

  app.put("/api/employees/:id/administrative", { preHandler: requirePermission("employees.edit") }, async (req) => {
    await assertPermission(req.user!.id, "employees.edit");
    const { id } = IdParams.parse(req.params);
    const body = AdministrativeBody.parse(req.body);
    const { e } = await loadEmployee(id);
    await db.update(schema.employees).set({ ...body, updatedAt: new Date() }).where(eq(schema.employees.id, id));
    await audit(req, "employee.administrative_changed", { type: "employee", id }, diff(administrativeOf(e), body));
    return { ok: true };
  });

  app.put("/api/employees/:id/sensitive", { preHandler: requirePermission("employees.sensitive") }, async (req) => {
    await assertPermission(req.user!.id, "employees.sensitive");
    const { id } = IdParams.parse(req.params);
    const body = SensitiveBody.parse(req.body);
    const { e } = await loadEmployee(id);
    const next = {
      nationalNumber: body.nationalNumber.replace(/\D/g, ""),
      idCardNumber: body.idCardNumber,
      iban: body.iban ? formatIban(body.iban) : "",
    };
    const before = { nationalNumber: dec(e.nationalNumberEnc), idCardNumber: dec(e.idCardNumberEnc), iban: dec(e.ibanEnc) };
    await db
      .update(schema.employees)
      .set({
        nationalNumberEnc: enc(next.nationalNumber),
        idCardNumberEnc: enc(next.idCardNumber),
        ibanEnc: enc(next.iban),
        updatedAt: new Date(),
      })
      .where(eq(schema.employees.id, id));
    // Values are never written to the audit log; only which fields changed.
    await audit(req, "employee.sensitive_changed", { type: "employee", id }, { fields: changedKeys(before, next) });
    return { ok: true };
  });

  // --- Import from Entra ID -----------------------------------------------

  app.get("/api/employees/entra-users", { preHandler: requirePermission("employees.import") }, async (): Promise<EntraUserDto[]> => {
    const [graphUsers, tid] = await Promise.all([listUsers(), tenantId()]);
    const existing = await db
      .select({ oid: schema.users.entraObjectId, tid: schema.users.entraTenantId, email: schema.users.email, employeeId: schema.employees.id })
      .from(schema.users)
      .leftJoin(schema.employees, eq(schema.employees.userId, schema.users.id));
    const importedOids = new Set(existing.filter((x) => x.employeeId && x.tid === tid).map((x) => x.oid));
    const importedEmails = new Set(existing.filter((x) => x.employeeId).map((x) => x.email.toLowerCase()));
    return graphUsers.map((g) => ({
      id: g.id,
      displayName: g.displayName || emailOf(g),
      email: emailOf(g),
      jobTitle: g.jobTitle,
      department: g.department,
      imported: importedOids.has(g.id) || importedEmails.has(emailOf(g)),
    }));
  });

  app.post("/api/employees/import", { preHandler: requirePermission("employees.import") }, async (req): Promise<ImportResult> => {
    await assertPermission(req.user!.id, "employees.import");
    const body = ImportBody.parse(req.body);
    await assertCanGiveRoles(await actorAccess(req), body.roleIds);
    const tid = await tenantId();
    const result: ImportResult = { imported: 0, linked: 0, skipped: [] };

    for (const graphId of [...new Set(body.userIds)]) {
      // Re-read from Microsoft: never trust names or e-mail addresses sent by the browser.
      let g;
      try {
        g = await getUser(graphId);
      } catch (err) {
        result.skipped.push({ id: graphId, reason: err instanceof HttpError ? tr(req, err.key, err.vars) : tr(req, "graphNotFound") });
        continue;
      }
      if (g.accountEnabled === false) {
        result.skipped.push({ id: graphId, reason: tr(req, "importAccountDisabled", { name: g.displayName ?? "" }) });
        continue;
      }
      const email = emailOf(g);
      const outcome = await db.transaction(async (tx) => {
        let [user] = await tx
          .select()
          .from(schema.users)
          .where(and(eq(schema.users.entraTenantId, tid), eq(schema.users.entraObjectId, g.id)));
        let linked = false;
        if (!user) {
          const [byEmail] = await tx.select().from(schema.users).where(sql`lower(${schema.users.email}) = ${email}`);
          if (byEmail?.entraObjectId) return { skip: tr(req, "importEmailTaken", { name: g.displayName ?? "" }) };
          if (byEmail) {
            [user] = await tx
              .update(schema.users)
              .set({ entraTenantId: tid, entraObjectId: g.id, updatedAt: new Date() })
              .where(eq(schema.users.id, byEmail.id))
              .returning();
            linked = true;
          }
        }
        if (!user) {
          [user] = await tx
            .insert(schema.users)
            .values({ email, displayName: g.displayName || email, entraTenantId: tid, entraObjectId: g.id })
            .returning();
        }
        const [hasEmployee] = await tx
          .select({ id: schema.employees.id })
          .from(schema.employees)
          .where(eq(schema.employees.userId, user!.id));
        if (hasEmployee) return { skip: tr(req, "importAlreadyEmployee", { name: g.displayName ?? "" }) };

        const [employee] = await tx
          .insert(schema.employees)
          .values({
            userId: user!.id,
            firstName: g.givenName ?? "",
            lastName: g.surname ?? "",
            jobTitle: g.jobTitle ?? "",
            department: g.department ?? "",
            mobilePhone: g.mobilePhone ?? "",
          })
          .returning({ id: schema.employees.id });
        if (body.roleIds.length) {
          await tx
            .insert(schema.userRoles)
            .values(body.roleIds.map((roleId) => ({ userId: user!.id, roleId })))
            .onConflictDoNothing();
        }
        return { userId: user!.id, employeeId: employee!.id, linked };
      });

      if ("skip" in outcome) {
        result.skipped.push({ id: graphId, reason: outcome.skip! });
        continue;
      }
      clearAccessCache(outcome.userId);
      if (outcome.linked) result.linked++;
      else result.imported++;
      await audit(req, "employee.imported", { type: "employee", id: outcome.employeeId }, {
        email,
        displayName: g.displayName,
        roleIds: body.roleIds,
        linkedExistingUser: outcome.linked,
      });
    }
    return result;
  });

  // --- Counters -----------------------------------------------------------

  app.get("/api/employees/:id/counters", { preHandler: requirePermission("employees.view") }, async (req): Promise<CounterDto[]> => {
    const { id } = IdParams.parse(req.params);
    const year = YearQuery.parse(req.query).year ?? new Date().getFullYear();
    await loadEmployee(id);
    const rows = await db
      .select()
      .from(schema.employeeCounters)
      .where(and(eq(schema.employeeCounters.employeeId, id), eq(schema.employeeCounters.year, year)));
    return counterDtos(id, year, rows);
  });

  // Only the start balance of a counter can be changed; the counters themselves are fixed.
  app.put("/api/employees/:id/counters/:type/:year", { preHandler: requirePermission("employees.counters") }, async (req) => {
    await assertPermission(req.user!.id, "employees.counters");
    const { id, type, year } = CounterParams.parse(req.params);
    const { openingBalance } = CounterBody.parse(req.body);
    await loadEmployee(id);
    const key = and(
      eq(schema.employeeCounters.employeeId, id),
      eq(schema.employeeCounters.counterType, type),
      eq(schema.employeeCounters.year, year),
    );
    const [old] = await db.select().from(schema.employeeCounters).where(key);
    const before = old?.openingBalance ?? 0;
    if (old) {
      await db.update(schema.employeeCounters).set({ openingBalance, updatedAt: new Date() }).where(key);
    } else {
      await db.insert(schema.employeeCounters).values({ employeeId: id, counterType: type, year, openingBalance });
    }
    if (before !== openingBalance) {
      await audit(req, "employee.counter_changed", { type: "employee", id }, {
        counter: type,
        year,
        before: { openingBalance: before },
        after: { openingBalance },
      });
    }
    const rows = await db
      .select()
      .from(schema.employeeCounters)
      .where(and(eq(schema.employeeCounters.employeeId, id), eq(schema.employeeCounters.year, year)));
    return (await counterDtos(id, year, rows)).find((c) => c.type === type)!;
  });

  // --- Documents ----------------------------------------------------------

  app.get("/api/employees/:id/documents", { preHandler: requirePermission("employees.documents.view") }, async (req): Promise<DocumentDto[]> => {
    const { id } = IdParams.parse(req.params);
    await loadEmployee(id);
    const rows = await db
      .select({
        id: schema.employeeDocuments.id,
        fileName: schema.employeeDocuments.fileName,
        category: schema.employeeDocuments.category,
        sizeBytes: schema.employeeDocuments.sizeBytes,
        contentType: schema.employeeDocuments.contentType,
        uploadedAt: schema.employeeDocuments.uploadedAt,
        uploadedBy: schema.users.displayName,
      })
      .from(schema.employeeDocuments)
      .leftJoin(schema.users, eq(schema.users.id, schema.employeeDocuments.uploadedBy))
      .where(eq(schema.employeeDocuments.employeeId, id))
      .orderBy(desc(schema.employeeDocuments.uploadedAt));
    return rows.map((r) => ({ ...r, uploadedAt: r.uploadedAt.toISOString() }));
  });

  app.post("/api/employees/:id/documents", { preHandler: requirePermission("employees.documents.manage") }, async (req) => {
    await assertPermission(req.user!.id, "employees.documents.manage");
    const { id } = IdParams.parse(req.params);
    await loadEmployee(id);
    const file = await req.file({ limits: { fileSize: MAX_DOCUMENT_BYTES, files: 1 } });
    if (!file) throw badRequest("chooseFile");
    const content = await file.toBuffer();
    if (content.length === 0) throw badRequest("fileEmpty");
    const categoryField = file.fields.category;
    const category =
      categoryField && !Array.isArray(categoryField) && "value" in categoryField ? String(categoryField.value).trim().slice(0, 60) : "";
    const fileName = file.filename.replace(/[\\/]/g, "_").slice(0, 200) || "document";
    const [row] = await db
      .insert(schema.employeeDocuments)
      .values({
        employeeId: id,
        fileName,
        category,
        contentType: file.mimetype.slice(0, 100) || "application/octet-stream",
        sizeBytes: content.length,
        content,
        uploadedBy: req.user!.id,
      })
      .returning({ id: schema.employeeDocuments.id });
    await audit(req, "employee.document_uploaded", { type: "employee", id }, { documentId: row!.id, fileName, category, sizeBytes: content.length });
    return { id: row!.id };
  });

  app.get(
    "/api/employees/:id/documents/:subId/download",
    { preHandler: requirePermission("employees.documents.view") },
    async (req, reply) => {
      const { id, subId } = SubParams.parse(req.params);
      const [doc] = await db
        .select()
        .from(schema.employeeDocuments)
        .where(and(eq(schema.employeeDocuments.id, subId), eq(schema.employeeDocuments.employeeId, id)));
      if (!doc) throw notFound("documentNotFound");
      await audit(req, "employee.document_downloaded", { type: "employee", id }, { documentId: subId, fileName: doc.fileName });
      // Always a download, never rendered inline: an uploaded HTML or SVG file cannot run in our origin.
      return reply
        .header("Content-Type", "application/octet-stream")
        .header("Content-Disposition", contentDisposition(doc.fileName))
        .header("Cache-Control", "private, no-store")
        .send(doc.content);
    },
  );

  app.delete("/api/employees/:id/documents/:subId", { preHandler: requirePermission("employees.documents.manage") }, async (req) => {
    await assertPermission(req.user!.id, "employees.documents.manage");
    const { id, subId } = SubParams.parse(req.params);
    const [row] = await db
      .delete(schema.employeeDocuments)
      .where(and(eq(schema.employeeDocuments.id, subId), eq(schema.employeeDocuments.employeeId, id)))
      .returning({ fileName: schema.employeeDocuments.fileName });
    if (!row) throw notFound("documentNotFound");
    await audit(req, "employee.document_deleted", { type: "employee", id }, { documentId: subId, fileName: row.fileName });
    return { ok: true };
  });
};
