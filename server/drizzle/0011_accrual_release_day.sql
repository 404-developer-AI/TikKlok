ALTER TABLE "counter_accrual_rules" ADD COLUMN "day_of_month" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "counter_accrual_rules" ADD COLUMN "year_total" numeric(8, 2);