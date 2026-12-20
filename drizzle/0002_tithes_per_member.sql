ALTER TYPE "public"."service" ADD VALUE 'SUNDAY_MORNING';--> statement-breakpoint
ALTER TYPE "public"."service" ADD VALUE 'SUNDAY_AFTERNOON';--> statement-breakpoint
ALTER TABLE "ledger_entries" DROP CONSTRAINT "ledger_general_has_no_member";--> statement-breakpoint
ALTER TABLE "ledger_entries" DROP CONSTRAINT "ledger_general_has_service";--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_member_required_for_commitments" CHECK ("ledger_entries"."fund" IN ('TITHE','OFFERING') OR "ledger_entries"."member_id" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_service_only_on_tithes_offerings" CHECK ("ledger_entries"."fund" IN ('TITHE','OFFERING') OR "ledger_entries"."service" IS NULL);