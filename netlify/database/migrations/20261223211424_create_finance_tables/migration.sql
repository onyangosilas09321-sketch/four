CREATE TYPE "finance_entry_type" AS ENUM('income', 'expense');--> statement-breakpoint
CREATE TABLE "finance_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"email" text NOT NULL UNIQUE,
	"name" text NOT NULL,
	"salt" text NOT NULL,
	"verifier" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "finance_entries" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "finance_entries_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"account_id" uuid NOT NULL,
	"description" text NOT NULL,
	"type" "finance_entry_type" NOT NULL,
	"cents" integer NOT NULL,
	CONSTRAINT "finance_entries_positive_amount" CHECK ("cents" > 0)
);
--> statement-breakpoint
CREATE TABLE "finance_sessions" (
	"digest" text PRIMARY KEY,
	"account_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "finance_entries_account_id_idx" ON "finance_entries" ("account_id","id");--> statement-breakpoint
ALTER TABLE "finance_entries" ADD CONSTRAINT "finance_entries_account_id_finance_accounts_id_fkey" FOREIGN KEY ("account_id") REFERENCES "finance_accounts"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "finance_sessions" ADD CONSTRAINT "finance_sessions_account_id_finance_accounts_id_fkey" FOREIGN KEY ("account_id") REFERENCES "finance_accounts"("id") ON DELETE CASCADE;