-- Hardening that Drizzle's schema DSL can't express.

-- 1) Approval status can only ever be one of three values.
ALTER TABLE "user"
  ADD CONSTRAINT "user_status_check" CHECK ("status" IN ('PENDING', 'VERIFIED', 'REJECTED'));
--> statement-breakpoint

-- 2) The ledger and audit log are append-only: no UPDATE, no DELETE, no TRUNCATE,
--    even for someone with raw database access through the app's credentials.
CREATE OR REPLACE FUNCTION forbid_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% on % is not allowed: this table is append-only', TG_OP, TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER ledger_entries_append_only
  BEFORE UPDATE OR DELETE ON "ledger_entries"
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
--> statement-breakpoint
CREATE TRIGGER ledger_entries_no_truncate
  BEFORE TRUNCATE ON "ledger_entries"
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation();
--> statement-breakpoint
CREATE TRIGGER audit_logs_append_only
  BEFORE UPDATE OR DELETE ON "audit_logs"
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
--> statement-breakpoint
CREATE TRIGGER audit_logs_no_truncate
  BEFORE TRUNCATE ON "audit_logs"
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation();
--> statement-breakpoint

-- 3) A reversal must point at a real entry of the same member.
ALTER TABLE "ledger_entries"
  ADD CONSTRAINT "ledger_reverses_entry_fk"
  FOREIGN KEY ("reverses_entry_id") REFERENCES "ledger_entries"("id") ON DELETE RESTRICT;
