CREATE TYPE "public"."commitment_type" AS ENUM('BUILDING_FUND', 'FOREIGN_MISSIONS', 'LOCAL_MISSIONS', 'MISSIONS_CONFERENCE', 'OTHERS');--> statement-breakpoint
CREATE TYPE "public"."ledger_entry_kind" AS ENUM('PAYMENT', 'ADJUSTMENT', 'REVERSAL');--> statement-breakpoint
CREATE TYPE "public"."fund" AS ENUM('TITHE', 'OFFERING', 'BUILDING_FUND', 'FOREIGN_MISSIONS', 'LOCAL_MISSIONS', 'MISSIONS_CONFERENCE', 'OTHERS');--> statement-breakpoint
CREATE TYPE "public"."payment_method" AS ENUM('CASH', 'CHECK', 'BANK_TRANSFER', 'OTHER');--> statement-breakpoint
CREATE TYPE "public"."commitment_schedule" AS ENUM('MONTHLY', 'PERIOD');--> statement-breakpoint
CREATE TYPE "public"."service" AS ENUM('SUNDAY', 'WEDNESDAY');--> statement-breakpoint
CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp,
	"refresh_token_expires_at" timestamp,
	"scope" text,
	"password" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rate_limit" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"count" integer NOT NULL,
	"last_request" bigint NOT NULL,
	CONSTRAINT "rate_limit_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	"impersonated_by" text,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"username" text,
	"display_username" text,
	"role" text,
	"banned" boolean DEFAULT false,
	"ban_reason" text,
	"ban_expires" timestamp,
	"status" text DEFAULT 'PENDING' NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email"),
	CONSTRAINT "user_username_unique" UNIQUE("username")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" text NOT NULL,
	"action" text NOT NULL,
	"target_type" text NOT NULL,
	"target_id" text,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "commitment_members" (
	"commitment_id" uuid NOT NULL,
	"member_id" text NOT NULL,
	"target_amount" bigint,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "commitment_members_commitment_id_member_id_pk" PRIMARY KEY("commitment_id","member_id"),
	CONSTRAINT "commitment_members_target_positive" CHECK ("commitment_members"."target_amount" IS NULL OR "commitment_members"."target_amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "commitments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type" "commitment_type" NOT NULL,
	"name" text NOT NULL,
	"schedule" "commitment_schedule" NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date,
	"created_by" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "commitments_name_present" CHECK (length(btrim("commitments"."name")) > 0),
	CONSTRAINT "commitments_period_has_end" CHECK ("commitments"."schedule" <> 'PERIOD' OR "commitments"."end_date" IS NOT NULL),
	CONSTRAINT "commitments_end_after_start" CHECK ("commitments"."end_date" IS NULL OR "commitments"."end_date" >= "commitments"."start_date")
);
--> statement-breakpoint
CREATE TABLE "ledger_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_id" text,
	"commitment_id" uuid,
	"fund" "fund" NOT NULL,
	"kind" "ledger_entry_kind" NOT NULL,
	"amount" bigint NOT NULL,
	"method" "payment_method",
	"reference" text,
	"given_to" text,
	"service" "service",
	"note" text,
	"received_on" date NOT NULL,
	"reverses_entry_id" uuid,
	"idempotency_key" text NOT NULL,
	"recorded_by" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "ledger_amount_nonzero" CHECK ("ledger_entries"."amount" <> 0),
	CONSTRAINT "ledger_payment_positive" CHECK ("ledger_entries"."kind" <> 'PAYMENT' OR "ledger_entries"."amount" > 0),
	CONSTRAINT "ledger_adjustment_needs_reason" CHECK ("ledger_entries"."kind" <> 'ADJUSTMENT' OR ("ledger_entries"."commitment_id" IS NOT NULL AND length(btrim(coalesce("ledger_entries"."note", ''))) > 0)),
	CONSTRAINT "ledger_reversal_links_entry" CHECK (("ledger_entries"."kind" = 'REVERSAL') = ("ledger_entries"."reverses_entry_id" IS NOT NULL)),
	CONSTRAINT "ledger_general_has_no_member" CHECK (("ledger_entries"."fund" IN ('TITHE','OFFERING')) = ("ledger_entries"."member_id" IS NULL)),
	CONSTRAINT "ledger_general_has_service" CHECK (("ledger_entries"."fund" IN ('TITHE','OFFERING')) = ("ledger_entries"."service" IS NOT NULL)),
	CONSTRAINT "ledger_commitment_rows_linked" CHECK ("ledger_entries"."fund" IN ('TITHE','OFFERING') OR "ledger_entries"."commitment_id" IS NOT NULL),
	CONSTRAINT "ledger_general_has_no_commitment" CHECK ("ledger_entries"."fund" NOT IN ('TITHE','OFFERING') OR "ledger_entries"."commitment_id" IS NULL)
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commitment_members" ADD CONSTRAINT "commitment_members_commitment_id_commitments_id_fk" FOREIGN KEY ("commitment_id") REFERENCES "public"."commitments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commitment_members" ADD CONSTRAINT "commitment_members_member_id_user_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commitments" ADD CONSTRAINT "commitments_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_member_id_user_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_commitment_id_commitments_id_fk" FOREIGN KEY ("commitment_id") REFERENCES "public"."commitments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_recorded_by_user_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_assignment_fk" FOREIGN KEY ("commitment_id","member_id") REFERENCES "public"."commitment_members"("commitment_id","member_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_userId_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "session_userId_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");--> statement-breakpoint
CREATE INDEX "audit_created_idx" ON "audit_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "commitment_members_member_idx" ON "commitment_members" USING btree ("member_id");--> statement-breakpoint
CREATE UNIQUE INDEX "commitments_type_name_start_uq" ON "commitments" USING btree ("type","name","start_date");--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_idempotency_uq" ON "ledger_entries" USING btree ("idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_reverses_uq" ON "ledger_entries" USING btree ("reverses_entry_id");--> statement-breakpoint
CREATE INDEX "ledger_member_idx" ON "ledger_entries" USING btree ("member_id","created_at");--> statement-breakpoint
CREATE INDEX "ledger_commitment_idx" ON "ledger_entries" USING btree ("commitment_id","member_id");--> statement-breakpoint
CREATE INDEX "ledger_service_idx" ON "ledger_entries" USING btree ("service","received_on");