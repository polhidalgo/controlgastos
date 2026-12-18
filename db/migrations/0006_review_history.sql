-- Start recording at installation. Earlier weeks use the oldest available snapshot
-- and are explicitly labelled as estimates. Re-running this file is safe.
BEGIN;
CREATE TABLE IF NOT EXISTS training_settings_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  bodyweight numeric,
  max_hr integer,
  manual jsonb NOT NULL,
  since_values jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS training_settings_history_date ON training_settings_history(recorded_at DESC, id DESC);

CREATE OR REPLACE FUNCTION save_training_snapshot() RETURNS void LANGUAGE sql AS $$
  INSERT INTO training_settings_history (bodyweight, max_hr, manual, since_values)
  SELECT s.bodyweight, s.max_hr,
         coalesce((SELECT jsonb_object_agg(key, manual) FROM one_rms), '{}'),
         coalesce((SELECT jsonb_object_agg(key, since) FROM one_rms WHERE since IS NOT NULL), '{}')
  FROM settings s WHERE s.id = 1;
$$;
SELECT save_training_snapshot() WHERE NOT EXISTS (SELECT 1 FROM training_settings_history);

CREATE OR REPLACE FUNCTION capture_training_settings() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM save_training_snapshot();
  RETURN NULL;
END;
$$;
-- The app commits manual max changes and settings in one batch. The last
-- write to settings closes the batch, also for pre-migration app versions.
CREATE OR REPLACE TRIGGER training_settings_changed
  AFTER INSERT OR UPDATE ON settings FOR EACH ROW EXECUTE FUNCTION capture_training_settings();

CREATE TABLE IF NOT EXISTS weekly_review_versions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  program_id uuid NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  week integer NOT NULL,
  model text NOT NULL,
  source text NOT NULL,
  content text NOT NULL,
  input_summary text NOT NULL,
  created_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS review_versions_week ON weekly_review_versions(program_id, week, created_at DESC);

CREATE OR REPLACE FUNCTION archive_weekly_review() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO weekly_review_versions(program_id, week, model, source, content, input_summary, created_at)
  VALUES (OLD.program_id, OLD.week, OLD.model, OLD.source, OLD.content, OLD.input_summary, OLD.created_at);
  RETURN NEW;
END;
$$;
CREATE OR REPLACE TRIGGER archive_prior_review
  BEFORE UPDATE ON weekly_reviews FOR EACH ROW EXECUTE FUNCTION archive_weekly_review();

CREATE TABLE IF NOT EXISTS review_preferences (
  id integer PRIMARY KEY CHECK(id = 1),
  scheduled boolean NOT NULL DEFAULT true
);
INSERT INTO review_preferences (id) VALUES (1) ON CONFLICT DO NOTHING;
CREATE INDEX IF NOT EXISTS sessions_by_program_week ON sessions(program_id, week, date);
CREATE INDEX IF NOT EXISTS logged_exercise_sessions ON set_logs(exercise_name, session_id) WHERE done;
COMMIT;
