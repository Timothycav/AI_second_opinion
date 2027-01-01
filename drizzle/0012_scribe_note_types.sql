-- AIS-91: add the MVP note types from AIS-89 that the 0011 enum didn't cover.
-- Postgres requires each ADD VALUE to be its own statement (and to be outside
-- a transaction), so we split per statement and let drizzle-kit run each in
-- its own transaction via the statement-breakpoint marker.

ALTER TYPE "public"."scribe_note_type" ADD VALUE IF NOT EXISTS 'nursing_shift';--> statement-breakpoint
ALTER TYPE "public"."scribe_note_type" ADD VALUE IF NOT EXISTS 'sbar';
