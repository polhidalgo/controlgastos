-- S&C Program schema. Applied once to the Neon project "sc-program".

CREATE TABLE settings (
  id integer PRIMARY KEY DEFAULT 1,
  start_date date NOT NULL DEFAULT '2026-12-14',
  bodyweight numeric(5,1),
  squat_1rm numeric(6,1),
  deadlift_1rm numeric(6,1),
  bench_1rm numeric(6,1),
  hang_snatch_1rm numeric(6,1),
  hang_clean_1rm numeric(6,1),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- kind: strength (day A/B/C) | conditioning (day main/optional) | mat (day null)
CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL,
  week integer NOT NULL,
  day text,
  date date NOT NULL,
  status text NOT NULL DEFAULT 'in_progress',
  readiness text,
  cmj_cm numeric(5,1),
  bodyweight numeric(5,1),
  session_rpe numeric(3,1),
  duration_min integer,
  protocol text,
  avg_hr integer,
  max_hr integer,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
CREATE UNIQUE INDEX sessions_planned_uq ON sessions (kind, week, day) WHERE kind IN ('strength', 'conditioning');
CREATE INDEX sessions_date_idx ON sessions (date);

CREATE TABLE set_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  exercise_key text NOT NULL,
  exercise_name text NOT NULL,
  set_number integer NOT NULL,
  weight_kg numeric(6,2),
  reps text,
  rpe numeric(3,1),
  done boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT set_logs_uq UNIQUE (session_id, exercise_key, set_number)
);
CREATE INDEX set_logs_name_idx ON set_logs (exercise_name);

CREATE TABLE exercise_notes (
  session_id uuid NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  exercise_key text NOT NULL,
  note text NOT NULL,
  PRIMARY KEY (session_id, exercise_key)
);

CREATE TABLE weekly_reviews (
  week integer PRIMARY KEY,
  week_start date NOT NULL,
  model text NOT NULL,
  content text NOT NULL,
  input_summary text NOT NULL,
  source text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Values from the program workbook (Resumen sheet). Hang clean 1RM was blank.
INSERT INTO settings (id, start_date, bodyweight, squat_1rm, deadlift_1rm, bench_1rm, hang_snatch_1rm)
VALUES (1, '2026-12-14', 79, 120, 150, 100, 45);
