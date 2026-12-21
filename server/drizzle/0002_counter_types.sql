-- Counters become a fixed list with payroll codes (COUNTER_TYPES in shared).
-- Free-form counters made by hand have no payroll code and are removed.
DELETE FROM "employee_counters";--> statement-breakpoint
ALTER TABLE "employee_counters" DROP COLUMN "name";--> statement-breakpoint
ALTER TABLE "employee_counters" DROP COLUMN "unit";--> statement-breakpoint
ALTER TABLE "employee_counters" DROP COLUMN "period_start";--> statement-breakpoint
ALTER TABLE "employee_counters" DROP COLUMN "period_end";--> statement-breakpoint
DROP INDEX "employee_counters_employee_idx";--> statement-breakpoint
ALTER TABLE "employee_counters" ADD COLUMN "counter_type" text NOT NULL;--> statement-breakpoint
ALTER TABLE "employee_counters" ADD COLUMN "year" integer NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "employee_counters_employee_type_year_idx" ON "employee_counters" USING btree ("employee_id","counter_type","year");
