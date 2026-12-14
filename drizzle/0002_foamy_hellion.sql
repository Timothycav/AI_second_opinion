ALTER TABLE "attempts" ADD COLUMN "decision_correct" integer;--> statement-breakpoint
ALTER TABLE "attempts" ADD COLUMN "decision_score_reason" text;--> statement-breakpoint
ALTER TABLE "attempts" ADD COLUMN "justification_feedback" jsonb;--> statement-breakpoint
ALTER TABLE "attempts" ADD COLUMN "justification_feedback_status" text;