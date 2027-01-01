-- AIS-93: drop the hard FK on case_set_cases.case_id.
--
-- A case set can reference either a row in `cases` (AI Second Opinion) or a
-- row in `scribe_cases` (Scribe Check). The `case_sets.case_type` column is
-- the discriminator; callers MUST select the matching cases table at query
-- time. Keeping a single FK to `cases` would make scribe case sets impossible
-- because the FK rejects any UUID that isn't in `cases`.
--
-- This is purely a constraint drop — no data migration is required. The
-- existing rows remain valid (all current rows reference `cases`).

ALTER TABLE "case_set_cases"
    DROP CONSTRAINT IF EXISTS "case_set_cases_case_id_cases_id_fk";
