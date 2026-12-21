CREATE TABLE "security_ip_proposals" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"ip" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"auto_blocked" boolean DEFAULT false NOT NULL,
	"reasons" text[] DEFAULT '{}'::text[] NOT NULL,
	"evidence" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"known_login" boolean DEFAULT false NOT NULL,
	"first_seen_at" timestamp with time zone NOT NULL,
	"last_seen_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	"decided_by" uuid,
	CONSTRAINT "security_ip_proposals_status" CHECK ("security_ip_proposals"."status" IN ('open', 'blocked', 'whitelisted', 'dismissed'))
);
--> statement-breakpoint
CREATE TABLE "security_ip_rules" (
	"ip" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"source" text NOT NULL,
	"reason" text,
	"proposal_id" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"expires_at" timestamp with time zone,
	"hit_count" bigint DEFAULT 0 NOT NULL,
	"last_hit_at" timestamp with time zone,
	CONSTRAINT "security_ip_rules_kind" CHECK ("security_ip_rules"."kind" IN ('block', 'whitelist')),
	CONSTRAINT "security_ip_rules_source" CHECK ("security_ip_rules"."source" IN ('auto', 'admin'))
);
--> statement-breakpoint
ALTER TABLE "security_ip_proposals" ADD CONSTRAINT "security_ip_proposals_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "security_ip_rules" ADD CONSTRAINT "security_ip_rules_proposal_id_security_ip_proposals_id_fk" FOREIGN KEY ("proposal_id") REFERENCES "public"."security_ip_proposals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "security_ip_rules" ADD CONSTRAINT "security_ip_rules_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "security_ip_proposals_open_ip" ON "security_ip_proposals" USING btree ("ip") WHERE "security_ip_proposals"."status" = 'open';--> statement-breakpoint
CREATE INDEX "audit_log_login_ip_idx" ON "audit_log" USING btree ("ip") WHERE "audit_log"."action" IN ('auth.login', 'setup.completed');