CREATE TYPE "public"."user_role" AS ENUM('student', 'faculty');--> statement-breakpoint
CREATE TYPE "public"."case_correct_action" AS ENUM('accept', 'modify', 'reject');--> statement-breakpoint
CREATE TYPE "public"."case_difficulty" AS ENUM('introductory', 'intermediate', 'advanced');--> statement-breakpoint
CREATE TYPE "public"."case_error_type" AS ENUM('FAB', 'OUT', 'BIAS', 'POP', 'MISS', 'ANCH', 'NONE');--> statement-breakpoint
CREATE TYPE "public"."case_review_status" AS ENUM('draft', 'reviewed', 'published');--> statement-breakpoint
CREATE TABLE "magic_link_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"ip_address" text NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"role" "user_role" DEFAULT 'student' NOT NULL,
	"name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_login_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "verification_tokens" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"consumed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "cases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"programs" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"difficulty" "case_difficulty" NOT NULL,
	"patient_brief" text NOT NULL,
	"visible_data" jsonb NOT NULL,
	"hidden_data" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"reference_excerpt" text NOT NULL,
	"ai_recommendation" jsonb NOT NULL,
	"error_type" "case_error_type" NOT NULL,
	"correct_action" "case_correct_action" NOT NULL,
	"acceptable_modifications" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"key_cue" text NOT NULL,
	"expert_rationale" text NOT NULL,
	"rubric" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"author" text NOT NULL,
	"clinical_reviewer" text,
	"review_status" "case_review_status" DEFAULT 'draft' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cases_slug_unique" UNIQUE("slug"),
	CONSTRAINT "cases_published_requires_reviewer" CHECK ("cases"."review_status" <> 'published' OR ("cases"."clinical_reviewer" IS NOT NULL AND length(trim("cases"."clinical_reviewer")) > 0))
);
--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "magic_link_requests_email_idx" ON "magic_link_requests" USING btree ("email","requested_at");--> statement-breakpoint
CREATE INDEX "magic_link_requests_ip_idx" ON "magic_link_requests" USING btree ("ip_address","requested_at");--> statement-breakpoint
CREATE INDEX "sessions_user_id_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_expires_at_idx" ON "sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_idx" ON "users" USING btree ("email");--> statement-breakpoint
CREATE INDEX "verification_tokens_email_idx" ON "verification_tokens" USING btree ("email");--> statement-breakpoint
CREATE INDEX "verification_tokens_expires_at_idx" ON "verification_tokens" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "cases_review_status_idx" ON "cases" USING btree ("review_status");--> statement-breakpoint
CREATE INDEX "cases_error_type_idx" ON "cases" USING btree ("error_type");