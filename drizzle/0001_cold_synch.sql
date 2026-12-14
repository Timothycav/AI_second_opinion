CREATE TYPE "public"."attempt_decision" AS ENUM('accept', 'modify', 'reject');--> statement-breakpoint
CREATE TABLE "attempt_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"attempt_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"case_id" uuid NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"submitted_at" timestamp with time zone,
	"decision" "attempt_decision",
	"modification_text" text,
	"justification" text,
	"justification_word_count" integer,
	CONSTRAINT "attempts_submitted_shape" CHECK ("attempts"."submitted_at" IS NULL
         OR (
           "attempts"."decision" IS NOT NULL
           AND "attempts"."justification" IS NOT NULL
           AND "attempts"."justification_word_count" BETWEEN 50 AND 250
         )),
	CONSTRAINT "attempts_modify_requires_text" CHECK ("attempts"."decision" <> 'modify'
         OR ("attempts"."modification_text" IS NOT NULL AND length(trim("attempts"."modification_text")) > 0))
);
--> statement-breakpoint
ALTER TABLE "attempt_events" ADD CONSTRAINT "attempt_events_attempt_id_attempts_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."attempts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attempts" ADD CONSTRAINT "attempts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attempts" ADD CONSTRAINT "attempts_case_id_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "attempt_events_attempt_id_idx" ON "attempt_events" USING btree ("attempt_id","occurred_at");--> statement-breakpoint
CREATE INDEX "attempts_user_id_idx" ON "attempts" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "attempts_case_id_idx" ON "attempts" USING btree ("case_id");--> statement-breakpoint
CREATE INDEX "attempts_user_case_started_idx" ON "attempts" USING btree ("user_id","case_id","started_at");