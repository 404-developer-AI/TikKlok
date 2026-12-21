CREATE TABLE "employee_equipment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"type_id" uuid NOT NULL,
	"values" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"handed_out_on" date,
	"returned_on" date,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "employee_equipment_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"item_id" uuid NOT NULL,
	"field_id" text NOT NULL,
	"file_name" text NOT NULL,
	"content_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"content" "bytea" NOT NULL,
	"uploaded_by" uuid,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "equipment_types" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"icon" text DEFAULT 'inventory_2' NOT NULL,
	"fields" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "employee_equipment" ADD CONSTRAINT "employee_equipment_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_equipment" ADD CONSTRAINT "employee_equipment_type_id_equipment_types_id_fk" FOREIGN KEY ("type_id") REFERENCES "public"."equipment_types"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_equipment_files" ADD CONSTRAINT "employee_equipment_files_item_id_employee_equipment_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."employee_equipment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_equipment_files" ADD CONSTRAINT "employee_equipment_files_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "employee_equipment_employee_idx" ON "employee_equipment" USING btree ("employee_id");--> statement-breakpoint
CREATE INDEX "employee_equipment_type_idx" ON "employee_equipment" USING btree ("type_id");--> statement-breakpoint
CREATE INDEX "employee_equipment_files_item_idx" ON "employee_equipment_files" USING btree ("item_id");--> statement-breakpoint
-- Starting equipment types; admins change or add types in the app.
INSERT INTO "equipment_types" ("name", "icon", "fields") VALUES
  ('Car', 'directions_car', '[{"id": "brand", "label": "Brand", "kind": "text", "required": false}, {"id": "model", "label": "Model", "kind": "text", "required": false}, {"id": "plate", "label": "License plate", "kind": "text", "required": true}, {"id": "vin", "label": "Chassis number (VIN)", "kind": "text", "required": false}, {"id": "mileage", "label": "Mileage (km)", "kind": "number", "required": false}, {"id": "year", "label": "Year", "kind": "number", "required": false}, {"id": "purchase", "label": "Purchase date", "kind": "date", "required": false}, {"id": "invoices", "label": "Invoices", "kind": "files", "required": false}]'::jsonb),
  ('Phone', 'smartphone', '[{"id": "brand", "label": "Brand", "kind": "text", "required": false}, {"id": "model", "label": "Model", "kind": "text", "required": false}, {"id": "number", "label": "Phone number", "kind": "text", "required": false}, {"id": "serial", "label": "IMEI or serial number", "kind": "text", "required": false}, {"id": "purchase", "label": "Purchase date", "kind": "date", "required": false}, {"id": "invoices", "label": "Invoice", "kind": "files", "required": false}]'::jsonb),
  ('Laptop', 'laptop', '[{"id": "brand", "label": "Brand", "kind": "text", "required": false}, {"id": "model", "label": "Model", "kind": "text", "required": false}, {"id": "serial", "label": "Serial number", "kind": "text", "required": false}, {"id": "purchase", "label": "Purchase date", "kind": "date", "required": false}, {"id": "invoices", "label": "Invoice", "kind": "files", "required": false}]'::jsonb),
  ('Work equipment and clothing', 'checkroom', '[{"id": "description", "label": "Description", "kind": "text", "required": true}, {"id": "size", "label": "Size", "kind": "text", "required": false}, {"id": "quantity", "label": "Quantity", "kind": "number", "required": false}, {"id": "purchase", "label": "Purchase date", "kind": "date", "required": false}, {"id": "invoices", "label": "Invoice", "kind": "files", "required": false}]'::jsonb);
