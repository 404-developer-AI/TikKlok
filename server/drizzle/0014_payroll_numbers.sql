ALTER TABLE "employees" ADD COLUMN "payroll_internal_number" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "payroll_contract_number" text DEFAULT '1' NOT NULL;