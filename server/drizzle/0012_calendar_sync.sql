CREATE TABLE "calendar_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"leave_request_id" uuid,
	"holiday_date" date,
	"holiday_name" text DEFAULT '' NOT NULL,
	"mailbox" text NOT NULL,
	"calendar_id" text NOT NULL,
	"event_id" text,
	"state" text NOT NULL,
	"error" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "calendar_events_kind" CHECK ("calendar_events"."kind" IN ('leave', 'holiday'))
);
--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "calendar_id" text;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "calendar_name" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_leave_request_id_leave_requests_id_fk" FOREIGN KEY ("leave_request_id") REFERENCES "public"."leave_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "calendar_events_leave_uq" ON "calendar_events" USING btree ("leave_request_id");--> statement-breakpoint
CREATE UNIQUE INDEX "calendar_events_holiday_uq" ON "calendar_events" USING btree ("employee_id","holiday_date");