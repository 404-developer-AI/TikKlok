/**
 * Equipment: types with admin-defined fields, and the items each employee has
 * in use (car, phone, laptop, clothing, ...) with files such as invoices.
 */
import { randomUUID } from "node:crypto";
import {
  EQUIPMENT_FIELD_KINDS,
  EQUIPMENT_ICONS,
  EQUIPMENT_LIMITS as L,
  type EquipmentField,
  type EquipmentFileDto,
  type EquipmentItemDto,
  type EquipmentTypeDto,
  type EquipmentValue,
} from "@tikklok/shared";
import { and, asc, count, desc, eq, inArray } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { assertPermission, requirePermission } from "../auth/rbac.js";
import { db, schema } from "../db/index.js";
import { audit } from "../lib/audit.js";
import { badRequest, conflict, notFound } from "../lib/errors.js";

const MAX_FILE_BYTES = 15 * 1024 * 1024;

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

const IdParams = z.object({ id: z.uuid() });
const ItemParams = z.object({ id: z.uuid(), itemId: z.uuid() });
const FileParams = z.object({ id: z.uuid(), itemId: z.uuid(), fileId: z.uuid() });

const kinds = EQUIPMENT_FIELD_KINDS.map((k) => k.value) as [string, ...string[]];
const icons = EQUIPMENT_ICONS.map((i) => i.value) as [string, ...string[]];

const TypeBody = z.object({
  name: z.string().trim().min(1, "Give the equipment type a name.").max(L.nameLength),
  icon: z.enum(icons, "Pick an icon from the list."),
  active: z.boolean().default(true),
  fields: z
    .array(
      z.object({
        id: z.string().min(1).max(64).optional(),
        label: z.string().trim().min(1, "Every field needs a name.").max(L.fieldLabelLength),
        kind: z.enum(kinds, "Pick a field type from the list."),
        required: z.boolean().default(false),
      }),
    )
    .max(L.fieldsPerType, `A type can have at most ${L.fieldsPerType} fields.`),
});

const optionalDate = z
  .union([z.iso.date(), z.literal(""), z.null()])
  .default(null)
  .transform((v) => v || null);

const ItemBody = z
  .object({
    values: z.record(z.string().max(64), z.union([z.string().max(L.longTextLength), z.number(), z.null()])).default({}),
    handedOutOn: optionalDate,
    returnedOn: optionalDate,
    notes: z.string().trim().max(L.notesLength).default(""),
  })
  .refine((v) => !v.handedOutOn || !v.returnedOn || v.returnedOn >= v.handedOutOn, {
    message: "The return date is before the hand-out date.",
    path: ["returnedOn"],
  });

const NewItemBody = z.intersection(z.object({ typeId: z.uuid() }), ItemBody);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type TypeRow = typeof schema.equipmentTypes.$inferSelect;
type ItemRow = typeof schema.employeeEquipment.$inferSelect;

const fieldsOf = (t: TypeRow) => t.fields as EquipmentField[];

async function loadType(id: string): Promise<TypeRow> {
  const [row] = await db.select().from(schema.equipmentTypes).where(eq(schema.equipmentTypes.id, id));
  if (!row) throw notFound("Equipment type not found.");
  return row;
}

async function assertEmployee(id: string): Promise<void> {
  const [row] = await db.select({ id: schema.employees.id }).from(schema.employees).where(eq(schema.employees.id, id));
  if (!row) throw notFound("Employee not found.");
}

async function loadItem(employeeId: string, itemId: string): Promise<ItemRow> {
  const [row] = await db
    .select()
    .from(schema.employeeEquipment)
    .where(and(eq(schema.employeeEquipment.id, itemId), eq(schema.employeeEquipment.employeeId, employeeId)));
  if (!row) throw notFound("Equipment not found.");
  return row;
}

/**
 * Keeps existing field ids, gives new fields an id, and refuses to change the
 * kind of an existing field (its stored values would no longer fit).
 */
function resolveFields(input: z.infer<typeof TypeBody>["fields"], existing: EquipmentField[]): EquipmentField[] {
  const known = new Map(existing.map((f) => [f.id, f]));
  const seen = new Set<string>();
  return input.map((f) => {
    if (f.id && known.has(f.id)) {
      if (seen.has(f.id)) throw badRequest("A field appears twice.");
      seen.add(f.id);
      const old = known.get(f.id)!;
      if (old.kind !== f.kind) throw badRequest(`The type of the field "${old.label}" cannot change. Add a new field instead.`);
      return { id: f.id, label: f.label, kind: old.kind, required: f.kind === "files" ? false : f.required };
    }
    return { id: randomUUID(), label: f.label, kind: f.kind as EquipmentField["kind"], required: f.kind === "files" ? false : f.required };
  });
}

/** Accepts "45000", "45 000", "45.000,5" and "12,5"; a comma is the decimal sign when both appear. */
function parseNumber(raw: string): number {
  let t = raw.replace(/[\s\u00a0']/g, "");
  if (t.includes(",") && t.includes(".")) t = t.replace(/\./g, "").replace(",", ".");
  else if (t.includes(",")) t = t.replace(",", ".");
  return t === "" ? NaN : Number(t);
}

/** Checks the values against the type's fields and drops values of fields that no longer exist. */
function cleanValues(fields: EquipmentField[], input: Record<string, EquipmentValue>): Record<string, EquipmentValue> {
  const out: Record<string, EquipmentValue> = {};
  for (const f of fields) {
    if (f.kind === "files") continue;
    let v = input[f.id] ?? null;
    if (typeof v === "string") v = v.trim();
    if (v === "") v = null;
    if (v !== null) {
      if (f.kind === "number") {
        const n = typeof v === "number" ? v : parseNumber(String(v));
        if (!Number.isFinite(n)) throw badRequest(`"${f.label}" must be a number.`);
        v = n;
      } else if (typeof v !== "string") {
        v = String(v);
      }
      if (f.kind === "date" && !z.iso.date().safeParse(v).success) throw badRequest(`"${f.label}" must be a date.`);
      if (f.kind === "text" && String(v).length > L.textLength) throw badRequest(`"${f.label}" is longer than ${L.textLength} characters.`);
    }
    if (f.required && v === null) throw badRequest(`Fill in "${f.label}".`);
    out[f.id] = v;
  }
  return out;
}

/** Values keyed by field label, for a readable audit log. */
function labelled(fields: EquipmentField[], values: Record<string, EquipmentValue>) {
  return Object.fromEntries(fields.filter((f) => f.kind !== "files").map((f) => [f.label, values[f.id] ?? null]));
}

function changed(before: Record<string, unknown>, after: Record<string, unknown>) {
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
    (k) => JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null),
  );
  return {
    before: Object.fromEntries(keys.map((k) => [k, before[k] ?? null])),
    after: Object.fromEntries(keys.map((k) => [k, after[k] ?? null])),
  };
}

async function itemDtos(rows: ItemRow[]): Promise<EquipmentItemDto[]> {
  if (rows.length === 0) return [];
  const typeIds = [...new Set(rows.map((r) => r.typeId))];
  const types = await db.select().from(schema.equipmentTypes).where(inArray(schema.equipmentTypes.id, typeIds));
  const files = await db
    .select({
      id: schema.employeeEquipmentFiles.id,
      itemId: schema.employeeEquipmentFiles.itemId,
      fieldId: schema.employeeEquipmentFiles.fieldId,
      fileName: schema.employeeEquipmentFiles.fileName,
      sizeBytes: schema.employeeEquipmentFiles.sizeBytes,
      uploadedAt: schema.employeeEquipmentFiles.uploadedAt,
    })
    .from(schema.employeeEquipmentFiles)
    .where(
      inArray(
        schema.employeeEquipmentFiles.itemId,
        rows.map((r) => r.id),
      ),
    )
    .orderBy(asc(schema.employeeEquipmentFiles.uploadedAt));
  return rows.map((r) => {
    const t = types.find((x) => x.id === r.typeId)!;
    return {
      id: r.id,
      typeId: r.typeId,
      typeName: t.name,
      icon: t.icon,
      values: r.values as Record<string, EquipmentValue>,
      handedOutOn: r.handedOutOn,
      returnedOn: r.returnedOn,
      notes: r.notes,
      files: files
        .filter((f) => f.itemId === r.id)
        .map(
          (f): EquipmentFileDto => ({
            id: f.id,
            fieldId: f.fieldId,
            fileName: f.fileName,
            sizeBytes: f.sizeBytes,
            uploadedAt: f.uploadedAt.toISOString(),
          }),
        ),
    };
  });
}

function contentDisposition(fileName: string): string {
  const ascii = fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

export const equipmentRoutes: FastifyPluginAsync = async (app) => {
  // --- Types --------------------------------------------------------------

  app.get("/api/equipment-types", { preHandler: requirePermission("equipment.view") }, async (): Promise<EquipmentTypeDto[]> => {
    const rows = await db.select().from(schema.equipmentTypes).orderBy(asc(schema.equipmentTypes.name));
    const counts = await db
      .select({ typeId: schema.employeeEquipment.typeId, n: count() })
      .from(schema.employeeEquipment)
      .groupBy(schema.employeeEquipment.typeId);
    return rows.map((t) => ({
      id: t.id,
      name: t.name,
      icon: t.icon,
      fields: fieldsOf(t),
      active: t.active,
      itemCount: counts.find((c) => c.typeId === t.id)?.n ?? 0,
    }));
  });

  app.post("/api/equipment-types", { preHandler: requirePermission("equipment.types") }, async (req) => {
    await assertPermission(req.user!.id, "equipment.types");
    const body = TypeBody.parse(req.body);
    const fields = resolveFields(body.fields, []);
    const [row] = await db
      .insert(schema.equipmentTypes)
      .values({ name: body.name, icon: body.icon, active: body.active, fields })
      .returning({ id: schema.equipmentTypes.id });
    await audit(req, "equipment_type.created", { type: "equipment_type", id: row!.id }, {
      name: body.name,
      icon: body.icon,
      active: body.active,
      fields: fields.map((f) => `${f.label} (${f.kind})`),
    });
    return { id: row!.id };
  });

  app.put("/api/equipment-types/:id", { preHandler: requirePermission("equipment.types") }, async (req) => {
    await assertPermission(req.user!.id, "equipment.types");
    const { id } = IdParams.parse(req.params);
    const body = TypeBody.parse(req.body);
    const old = await loadType(id);
    const fields = resolveFields(body.fields, fieldsOf(old));
    await db
      .update(schema.equipmentTypes)
      .set({ name: body.name, icon: body.icon, active: body.active, fields, updatedAt: new Date() })
      .where(eq(schema.equipmentTypes.id, id));
    const describe = (t: { name: string; icon: string; active: boolean; fields: EquipmentField[] }) => ({
      name: t.name,
      icon: t.icon,
      active: t.active,
      fields: t.fields.map((f) => `${f.label} (${f.kind}${f.required ? ", required" : ""})`),
    });
    await audit(req, "equipment_type.changed", { type: "equipment_type", id }, changed(describe({ ...old, fields: fieldsOf(old) }), describe({ ...body, fields })));
    return { ok: true };
  });

  app.delete("/api/equipment-types/:id", { preHandler: requirePermission("equipment.types") }, async (req) => {
    await assertPermission(req.user!.id, "equipment.types");
    const { id } = IdParams.parse(req.params);
    const old = await loadType(id);
    const [used] = await db.select({ n: count() }).from(schema.employeeEquipment).where(eq(schema.employeeEquipment.typeId, id));
    if ((used?.n ?? 0) > 0) {
      throw conflict("Employees have equipment of this type. Turn the type off instead, so it cannot be handed out any more.", "type_in_use");
    }
    await db.delete(schema.equipmentTypes).where(eq(schema.equipmentTypes.id, id));
    await audit(req, "equipment_type.deleted", { type: "equipment_type", id }, { name: old.name });
    return { ok: true };
  });

  // --- Items of an employee -------------------------------------------------

  app.get("/api/employees/:id/equipment", { preHandler: requirePermission("equipment.view") }, async (req): Promise<EquipmentItemDto[]> => {
    const { id } = IdParams.parse(req.params);
    await assertEmployee(id);
    const rows = await db
      .select()
      .from(schema.employeeEquipment)
      .where(eq(schema.employeeEquipment.employeeId, id))
      .orderBy(desc(schema.employeeEquipment.handedOutOn), desc(schema.employeeEquipment.createdAt));
    return itemDtos(rows);
  });

  app.post("/api/employees/:id/equipment", { preHandler: requirePermission("equipment.manage") }, async (req) => {
    await assertPermission(req.user!.id, "equipment.manage");
    const { id } = IdParams.parse(req.params);
    const body = NewItemBody.parse(req.body);
    await assertEmployee(id);
    const type = await loadType(body.typeId);
    if (!type.active) throw badRequest("This equipment type is turned off. Pick another type or turn it on again.");
    const fields = fieldsOf(type);
    const values = cleanValues(fields, body.values);
    const [row] = await db
      .insert(schema.employeeEquipment)
      .values({ employeeId: id, typeId: type.id, values, handedOutOn: body.handedOutOn, returnedOn: body.returnedOn, notes: body.notes })
      .returning();
    await audit(req, "employee.equipment_added", { type: "employee", id }, {
      itemId: row!.id,
      type: type.name,
      ...labelled(fields, values),
      handedOutOn: body.handedOutOn,
      returnedOn: body.returnedOn,
    });
    return (await itemDtos([row!]))[0];
  });

  app.put("/api/employees/:id/equipment/:itemId", { preHandler: requirePermission("equipment.manage") }, async (req) => {
    await assertPermission(req.user!.id, "equipment.manage");
    const { id, itemId } = ItemParams.parse(req.params);
    const body = ItemBody.parse(req.body);
    const old = await loadItem(id, itemId);
    const type = await loadType(old.typeId);
    const fields = fieldsOf(type);
    const values = cleanValues(fields, body.values);
    const [row] = await db
      .update(schema.employeeEquipment)
      .set({ values, handedOutOn: body.handedOutOn, returnedOn: body.returnedOn, notes: body.notes, updatedAt: new Date() })
      .where(eq(schema.employeeEquipment.id, itemId))
      .returning();
    const snapshot = (r: { values: unknown; handedOutOn: string | null; returnedOn: string | null; notes: string }) => ({
      ...labelled(fields, r.values as Record<string, EquipmentValue>),
      "Handed out": r.handedOutOn,
      Returned: r.returnedOn,
      Notes: r.notes,
    });
    await audit(req, "employee.equipment_changed", { type: "employee", id }, {
      itemId,
      type: type.name,
      ...changed(snapshot(old), snapshot({ ...body, values })),
    });
    return (await itemDtos([row!]))[0];
  });

  app.delete("/api/employees/:id/equipment/:itemId", { preHandler: requirePermission("equipment.manage") }, async (req) => {
    await assertPermission(req.user!.id, "equipment.manage");
    const { id, itemId } = ItemParams.parse(req.params);
    const old = await loadItem(id, itemId);
    const type = await loadType(old.typeId);
    await db.delete(schema.employeeEquipment).where(eq(schema.employeeEquipment.id, itemId));
    await audit(req, "employee.equipment_deleted", { type: "employee", id }, {
      itemId,
      type: type.name,
      ...labelled(fieldsOf(type), old.values as Record<string, EquipmentValue>),
    });
    return { ok: true };
  });

  // --- Files of an item -----------------------------------------------------

  app.post("/api/employees/:id/equipment/:itemId/files", { preHandler: requirePermission("equipment.manage") }, async (req) => {
    await assertPermission(req.user!.id, "equipment.manage");
    const { id, itemId } = ItemParams.parse(req.params);
    const item = await loadItem(id, itemId);
    const type = await loadType(item.typeId);
    const file = await req.file({ limits: { fileSize: MAX_FILE_BYTES, files: 1 } });
    if (!file) throw badRequest("Choose a file to upload.");
    const fieldIdField = file.fields.fieldId;
    const fieldId = fieldIdField && !Array.isArray(fieldIdField) && "value" in fieldIdField ? String(fieldIdField.value) : "";
    const field = fieldsOf(type).find((f) => f.id === fieldId && f.kind === "files");
    if (!field) throw badRequest("This field does not take files.");
    const content = await file.toBuffer();
    if (content.length === 0) throw badRequest("The file is empty.");
    const fileName = file.filename.replace(/[\\/]/g, "_").slice(0, 200) || "file";
    const [row] = await db
      .insert(schema.employeeEquipmentFiles)
      .values({
        itemId,
        fieldId,
        fileName,
        contentType: file.mimetype.slice(0, 100) || "application/octet-stream",
        sizeBytes: content.length,
        content,
        uploadedBy: req.user!.id,
      })
      .returning({ id: schema.employeeEquipmentFiles.id });
    await audit(req, "employee.equipment_file_uploaded", { type: "employee", id }, {
      itemId,
      type: type.name,
      field: field.label,
      fileId: row!.id,
      fileName,
      sizeBytes: content.length,
    });
    return { id: row!.id };
  });

  app.get(
    "/api/employees/:id/equipment/:itemId/files/:fileId",
    { preHandler: requirePermission("equipment.view") },
    async (req, reply) => {
      const { id, itemId, fileId } = FileParams.parse(req.params);
      await loadItem(id, itemId);
      const [f] = await db
        .select()
        .from(schema.employeeEquipmentFiles)
        .where(and(eq(schema.employeeEquipmentFiles.id, fileId), eq(schema.employeeEquipmentFiles.itemId, itemId)));
      if (!f) throw notFound("File not found.");
      await audit(req, "employee.equipment_file_downloaded", { type: "employee", id }, { itemId, fileId, fileName: f.fileName });
      // Always a download, never rendered inline: an uploaded HTML or SVG file cannot run in our origin.
      return reply
        .header("Content-Type", "application/octet-stream")
        .header("Content-Disposition", contentDisposition(f.fileName))
        .header("Cache-Control", "private, no-store")
        .send(f.content);
    },
  );

  app.delete("/api/employees/:id/equipment/:itemId/files/:fileId", { preHandler: requirePermission("equipment.manage") }, async (req) => {
    await assertPermission(req.user!.id, "equipment.manage");
    const { id, itemId, fileId } = FileParams.parse(req.params);
    await loadItem(id, itemId);
    const [row] = await db
      .delete(schema.employeeEquipmentFiles)
      .where(and(eq(schema.employeeEquipmentFiles.id, fileId), eq(schema.employeeEquipmentFiles.itemId, itemId)))
      .returning({ fileName: schema.employeeEquipmentFiles.fileName });
    if (!row) throw notFound("File not found.");
    await audit(req, "employee.equipment_file_deleted", { type: "employee", id }, { itemId, fileId, fileName: row.fileName });
    return { ok: true };
  });
};
