CREATE TYPE "public"."case_set_study_label" AS ENUM('pre_test', 'post_test', 'practice');--> statement-breakpoint
CREATE TABLE "research_consents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	"consented" boolean NOT NULL,
	"consent_text_snapshot" text NOT NULL,
	"research_id_snapshot" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "is_researcher" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "case_sets" ADD COLUMN "study_label" "case_set_study_label";--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "term_label" text;--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "program" text;--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "level" text;--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "irb_protocol_number" text;--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "research_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "consent_text" text;--> statement-breakpoint
ALTER TABLE "research_consents" ADD CONSTRAINT "research_consents_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_consents" ADD CONSTRAINT "research_consents_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "research_consents_user_course_idx" ON "research_consents" USING btree ("user_id","course_id");--> statement-breakpoint
CREATE INDEX "research_consents_course_idx" ON "research_consents" USING btree ("course_id");