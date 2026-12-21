/**
 * Equipment that employees have in use (car, phone, laptop, clothing, ...).
 * Admins define the equipment types and their fields; HR records per employee
 * which items they have, with the values of those fields and files such as
 * invoices.
 */

export const EQUIPMENT_FIELD_KINDS = [
  { value: "text", label: "Text" },
  { value: "longtext", label: "Long text" },
  { value: "number", label: "Number" },
  { value: "date", label: "Date" },
  { value: "files", label: "Files" },
] as const;

export type EquipmentFieldKind = (typeof EQUIPMENT_FIELD_KINDS)[number]["value"];

/** Material icon names an equipment type can use. */
export const EQUIPMENT_ICONS = [
  { value: "directions_car", label: "Car" },
  { value: "smartphone", label: "Phone" },
  { value: "laptop", label: "Laptop" },
  { value: "tablet", label: "Tablet" },
  { value: "headset_mic", label: "Headset" },
  { value: "checkroom", label: "Clothing" },
  { value: "construction", label: "Tools" },
  { value: "key", label: "Key" },
  { value: "credit_card", label: "Card" },
  { value: "devices", label: "Device" },
  { value: "inventory_2", label: "Other" },
] as const;

export const EQUIPMENT_LIMITS = {
  nameLength: 60,
  fieldLabelLength: 60,
  fieldsPerType: 30,
  textLength: 200,
  longTextLength: 2000,
  notesLength: 2000,
} as const;

export interface EquipmentField {
  /** Stable id, set by the server. Values and files refer to it, so renaming a field keeps its data. */
  id: string;
  label: string;
  kind: EquipmentFieldKind;
  required: boolean;
}

export interface EquipmentTypeDto {
  id: string;
  name: string;
  icon: string;
  fields: EquipmentField[];
  /** Inactive types cannot be handed out any more; existing items keep them. */
  active: boolean;
  /** Number of items of this type, handed out or returned. */
  itemCount: number;
}

/** A field without `id` is new; the server gives it one. */
export interface EquipmentTypeInput {
  name: string;
  icon: string;
  active: boolean;
  fields: { id?: string; label: string; kind: EquipmentFieldKind; required: boolean }[];
}

export type EquipmentValue = string | number | null;

export interface EquipmentFileDto {
  id: string;
  fieldId: string;
  fileName: string;
  sizeBytes: number;
  uploadedAt: string;
}

export interface EquipmentItemDto {
  id: string;
  typeId: string;
  typeName: string;
  icon: string;
  values: Record<string, EquipmentValue>;
  handedOutOn: string | null;
  /** Set when the employee gave the item back. */
  returnedOn: string | null;
  notes: string;
  files: EquipmentFileDto[];
}

export interface EquipmentItemInput {
  typeId: string;
  values: Record<string, EquipmentValue>;
  handedOutOn: string | null;
  returnedOn: string | null;
  notes: string;
}
