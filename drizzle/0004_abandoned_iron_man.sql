CREATE TYPE "public"."case_set_cohort_tag" AS ENUM('pre', 'post');--> statement-breakpoint
ALTER TABLE "case_sets" ADD COLUMN "cohort_tag" "case_set_cohort_tag";