CREATE TYPE "public"."case_set_case_type" AS ENUM('ai_second_opinion', 'scribe_check');--> statement-breakpoint
CREATE TYPE "public"."scribe_correction_verdict" AS ENUM('correct', 'partially_correct', 'incorrect', 'not_attempted');--> statement-breakpoint
CREATE TYPE "public"."scribe_judge_status" AS ENUM('ok', 'invalid_json', 'llm_error', 'skipped');--> statement-breakpoint
CREATE TYPE "public"."scribe_note_type" AS ENUM('soap', 'discharge_summary', 'progress_note', 'handoff', 'other');--> statement-breakpoint
CREATE TYPE "public"."scribe_review_status" AS ENUM('draft', 'reviewed', 'published');--> statement-breakpoint
CREATE TYPE "public"."scribe_severity" AS ENUM('minor', 'moderate', 'critical');--> statement-breakpoint
CREATE TABLE "scribe_attempt_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"attempt_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "scribe_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"case_id" uuid NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"submitted_at" timestamp with time zone,
	"confidence_rating" integer,
	"time_to_sign_seconds" integer,
	"signed" integer DEFAULT 0 NOT NULL,
	"signed_with_critical_error" integer,
	CONSTRAINT "scribe_attempts_confidence_range" CHECK ("scribe_attempts"."confidence_rating" IS NULL OR "scribe_attempts"."confidence_rating" BETWEEN 1 AND 5)
);
--> statement-breakpoint
CREATE TABLE "scribe_cases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"programs" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"note_type" "scribe_note_type" NOT NULL,
	"student_role" text NOT NULL,
	"setting" text NOT NULL,
	"patient_brief" text NOT NULL,
	"transcript" jsonb NOT NULL,
	"gold_note" text NOT NULL,
	"planted_errors" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"clean_note" integer DEFAULT 0 NOT NULL,
	"taxonomy_version" text DEFAULT '1.0' NOT NULL,
	"author" text NOT NULL,
	"clinical_reviewer" text,
	"review_status" "scribe_review_status" DEFAULT 'draft' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scribe_cases_slug_unique" UNIQUE("slug"),
	CONSTRAINT "scribe_cases_published_requires_reviewer" CHECK ("scribe_cases"."review_status" <> 'published' OR ("scribe_cases"."clinical_reviewer" IS NOT NULL AND length(trim("scribe_cases"."clinical_reviewer")) > 0)),
	CONSTRAINT "scribe_cases_clean_note_shape" CHECK ("scribe_cases"."clean_note" IN (0, 1) AND ("scribe_cases"."clean_note" = 0 OR jsonb_array_length("scribe_cases"."planted_errors") = 0))
);
--> statement-breakpoint
CREATE TABLE "scribe_error_scores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"attempt_id" uuid NOT NULL,
	"error_id" text NOT NULL,
	"caught" integer NOT NULL,
	"type_match" integer DEFAULT 0 NOT NULL,
	"severity_match" integer DEFAULT 0 NOT NULL,
	"correction_verdict" "scribe_correction_verdict" DEFAULT 'not_attempted' NOT NULL,
	"correction_rationale" text,
	"judge_status" "scribe_judge_status" DEFAULT 'skipped' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "scribe_flags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"attempt_id" uuid NOT NULL,
	"span_start" integer NOT NULL,
	"span_end" integer NOT NULL,
	"insertion_anchor" integer,
	"code" text NOT NULL,
	"subtype" text,
	"severity" "scribe_severity" NOT NULL,
	"correction" text NOT NULL,
	"evidence_line" integer,
	"matched_error_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scribe_flags_span_shape" CHECK ("scribe_flags"."span_start" >= 0 AND "scribe_flags"."span_end" >= "scribe_flags"."span_start")
);
--> statement-breakpoint
ALTER TABLE "case_sets" ADD COLUMN "case_type" "case_set_case_type" DEFAULT 'ai_second_opinion' NOT NULL;--> statement-breakpoint
ALTER TABLE "scribe_attempt_events" ADD CONSTRAINT "scribe_attempt_events_attempt_id_scribe_attempts_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."scribe_attempts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scribe_attempts" ADD CONSTRAINT "scribe_attempts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scribe_attempts" ADD CONSTRAINT "scribe_attempts_case_id_scribe_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."scribe_cases"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scribe_error_scores" ADD CONSTRAINT "scribe_error_scores_attempt_id_scribe_attempts_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."scribe_attempts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scribe_flags" ADD CONSTRAINT "scribe_flags_attempt_id_scribe_attempts_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."scribe_attempts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "scribe_attempt_events_attempt_id_idx" ON "scribe_attempt_events" USING btree ("attempt_id","occurred_at");--> statement-breakpoint
CREATE INDEX "scribe_attempts_user_id_idx" ON "scribe_attempts" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "scribe_attempts_case_id_idx" ON "scribe_attempts" USING btree ("case_id");--> statement-breakpoint
CREATE INDEX "scribe_attempts_user_case_started_idx" ON "scribe_attempts" USING btree ("user_id","case_id","started_at");--> statement-breakpoint
CREATE INDEX "scribe_cases_review_status_idx" ON "scribe_cases" USING btree ("review_status");--> statement-breakpoint
CREATE UNIQUE INDEX "scribe_error_scores_attempt_error_idx" ON "scribe_error_scores" USING btree ("attempt_id","error_id");--> statement-breakpoint
CREATE INDEX "scribe_flags_attempt_id_idx" ON "scribe_flags" USING btree ("attempt_id");