ALTER TABLE "users" ADD COLUMN "utm_source" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "utm_medium" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "utm_campaign" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "utm_content" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "utm_term" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "first_seen_at" timestamp with time zone DEFAULT now();
