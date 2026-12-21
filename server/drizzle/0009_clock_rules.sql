ALTER TABLE "time_days" ADD COLUMN "calc_frozen" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "time_days" ADD COLUMN "frozen_start" text;--> statement-breakpoint
ALTER TABLE "time_days" ADD COLUMN "frozen_end" text;--> statement-breakpoint
-- Days approved before clock rules existed keep their clock times.
UPDATE "time_days" SET "calc_frozen" = true WHERE "approved_at" IS NOT NULL;
