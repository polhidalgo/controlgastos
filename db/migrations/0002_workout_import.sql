-- Heart-rate data imported from Zepp .fit exports (Amazfit watch / Helio Strap).

ALTER TABLE settings ADD COLUMN max_hr integer;
UPDATE settings SET max_hr = 189 WHERE id = 1;

ALTER TABLE sessions
  ADD COLUMN source text,                 -- null = logged by hand, 'zepp-fit' = imported
  ADD COLUMN external_id text,            -- 'fit:<manufacturer>:<start ISO>' for de-duplication
  ADD COLUMN device text,
  ADD COLUMN started_at timestamptz,
  ADD COLUMN min_hr integer,
  ADD COLUMN calories integer,
  ADD COLUMN training_effect numeric(3,1),
  ADD COLUMN anaerobic_effect numeric(3,1),
  ADD COLUMN training_load integer,
  ADD COLUMN trimp integer,               -- Edwards TRIMP from the zones below
  ADD COLUMN hr_zones jsonb,              -- seconds [below Z1, Z1, Z2, Z3, Z4, Z5] by % of max HR
  ADD COLUMN hr_series jsonb;             -- [[seconds from start, bpm], …] averaged every 10 s

CREATE UNIQUE INDEX sessions_external_uq ON sessions (external_id) WHERE external_id IS NOT NULL;
