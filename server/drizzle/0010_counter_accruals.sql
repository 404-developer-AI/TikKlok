CREATE TABLE "counter_accrual_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"counter_type" text NOT NULL,
	"amount" numeric(8, 2) NOT NULL,
	"from_month" text NOT NULL,
	"scope" text DEFAULT 'all' NOT NULL,
	"employee_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"skipped_months" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "counter_accruals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"rule_id" uuid NOT NULL,
	"counter_type" text NOT NULL,
	"month" text NOT NULL,
	"year" integer NOT NULL,
	"amount" numeric(8, 2) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "counter_accrual_rules" ADD CONSTRAINT "counter_accrual_rules_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "counter_accruals" ADD CONSTRAINT "counter_accruals_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "counter_accruals" ADD CONSTRAINT "counter_accruals_rule_id_counter_accrual_rules_id_fk" FOREIGN KEY ("rule_id") REFERENCES "public"."counter_accrual_rules"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "counter_accruals_employee_rule_month_idx" ON "counter_accruals" USING btree ("employee_id","rule_id","month");--> statement-breakpoint
CREATE INDEX "counter_accruals_employee_year_idx" ON "counter_accruals" USING btree ("employee_id","year");