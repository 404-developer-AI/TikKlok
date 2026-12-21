CREATE TABLE "leave_days" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"date" date NOT NULL,
	"counter_type" text NOT NULL,
	"minutes" integer NOT NULL,
	"days" numeric(4, 2) NOT NULL,
	"request_id" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "leave_days_minutes" CHECK ("leave_days"."minutes" > 0 AND "leave_days"."minutes" <= 1440)
);
--> statement-breakpoint
CREATE TABLE "leave_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"kind" text DEFAULT 'take' NOT NULL,
	"cancels_id" uuid,
	"counter_type" text NOT NULL,
	"from_date" date NOT NULL,
	"to_date" date NOT NULL,
	"portion" text NOT NULL,
	"days" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"comment" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	"decided_by" uuid,
	"decision_note" text DEFAULT '' NOT NULL,
	CONSTRAINT "leave_requests_kind" CHECK ("leave_requests"."kind" IN ('take', 'cancel')),
	CONSTRAINT "leave_requests_portion" CHECK ("leave_requests"."portion" IN ('full', 'half', 'hours')),
	CONSTRAINT "leave_requests_status" CHECK ("leave_requests"."status" IN ('pending', 'approved', 'refused', 'withdrawn', 'cancelled')),
	CONSTRAINT "leave_requests_dates" CHECK ("leave_requests"."to_date" >= "leave_requests"."from_date")
);
--> statement-breakpoint
ALTER TABLE "leave_days" ADD CONSTRAINT "leave_days_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_days" ADD CONSTRAINT "leave_days_request_id_leave_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."leave_requests"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_days" ADD CONSTRAINT "leave_days_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "leave_days_employee_date_idx" ON "leave_days" USING btree ("employee_id","date");--> statement-breakpoint
CREATE INDEX "leave_days_request_idx" ON "leave_days" USING btree ("request_id");--> statement-breakpoint
CREATE INDEX "leave_requests_employee_idx" ON "leave_requests" USING btree ("employee_id","from_date");--> statement-breakpoint
CREATE INDEX "leave_requests_pending_idx" ON "leave_requests" USING btree ("created_at") WHERE "leave_requests"."status" = 'pending';--> statement-breakpoint
CREATE UNIQUE INDEX "leave_requests_one_pending_cancel" ON "leave_requests" USING btree ("cancels_id") WHERE "leave_requests"."kind" = 'cancel' AND "leave_requests"."status" = 'pending';