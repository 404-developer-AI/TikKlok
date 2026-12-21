DROP INDEX "calendar_events_leave_uq";--> statement-breakpoint
ALTER TABLE "calendar_events" ADD COLUMN "leave_date" date;--> statement-breakpoint
ALTER TABLE "calendar_events" ADD COLUMN "start_time" text;--> statement-breakpoint
ALTER TABLE "calendar_events" ADD COLUMN "end_time" text;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD COLUMN "half_part" text;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD COLUMN "start_time" text;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD COLUMN "end_time" text;--> statement-breakpoint
CREATE UNIQUE INDEX "calendar_events_leave_day_uq" ON "calendar_events" USING btree ("leave_request_id","leave_date");--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_half_part" CHECK ("leave_requests"."half_part" IS NULL OR "leave_requests"."half_part" IN ('am', 'pm'));