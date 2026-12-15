-- Programs: the app runs whichever program is active, in the standard format (lib/program-format).
-- Program #1 is the built-in one (definition NULL = lib/program-format/current.ts), so nothing changes for it.
-- Old settings columns (start_date, *_1rm, one_rm_since) are left in place, unused, so this can be rolled back.

CREATE TABLE programs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'finished')),
  start_date date,
  definition jsonb,                         -- NULL = built-in program
  source_name text,                         -- uploaded file name
  issues jsonb NOT NULL DEFAULT '[]'::jsonb, -- warnings found when importing
  created_at timestamptz NOT NULL DEFAULT now(),
  activated_at timestamptz,
  finished_at timestamptz
);
CREATE UNIQUE INDEX programs_one_active ON programs ((true)) WHERE status = 'active';

INSERT INTO programs (id, name, status, start_date, activated_at)
SELECT '00000000-0000-0000-0000-000000000001', '8-week S&C · wrestling & grappling (advanced)', 'active', COALESCE((SELECT start_date FROM settings WHERE id = 1), DATE '2026-12-14'), now();

ALTER TABLE sessions ADD COLUMN program_id uuid REFERENCES programs(id) ON DELETE CASCADE;
UPDATE sessions SET program_id = '00000000-0000-0000-0000-000000000001';
ALTER TABLE sessions ALTER COLUMN program_id SET NOT NULL;
DROP INDEX sessions_planned_uq;
CREATE UNIQUE INDEX sessions_planned_uq ON sessions (program_id, kind, week, day) WHERE kind IN ('strength', 'conditioning');
CREATE INDEX sessions_program_idx ON sessions (program_id);

ALTER TABLE weekly_reviews ADD COLUMN program_id uuid REFERENCES programs(id) ON DELETE CASCADE;
UPDATE weekly_reviews SET program_id = '00000000-0000-0000-0000-000000000001';
ALTER TABLE weekly_reviews ALTER COLUMN program_id SET NOT NULL;
ALTER TABLE weekly_reviews DROP CONSTRAINT weekly_reviews_pkey;
ALTER TABLE weekly_reviews ADD PRIMARY KEY (program_id, week);

-- 1RMs by lift key, kept across programs (they only go up: lib/one-rm.ts).
CREATE TABLE one_rms (
  key text PRIMARY KEY,
  manual numeric(6,1),        -- typed in Settings
  since timestamptz           -- sets saved before this don't count (a reset)
);
INSERT INTO one_rms (key, manual, since)
SELECT t.k, t.v, (s.one_rm_since ->> t.k)::timestamptz
FROM settings s, LATERAL (VALUES
  ('squat', s.squat_1rm), ('deadlift', s.deadlift_1rm), ('bench', s.bench_1rm), ('hangSnatch', s.hang_snatch_1rm),
  ('hangClean', s.hang_clean_1rm), ('powerClean', s.power_clean_1rm), ('pullUp', s.pull_up_1rm), ('bss', s.bss_1rm)
) AS t(k, v)
WHERE s.id = 1;
