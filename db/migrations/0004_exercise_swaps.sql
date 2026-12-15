-- ⇄ Swap in the session logger: what was really done in a planned slot.
-- The slot's set_logs carry the real exercise name too, so history, 1RMs, charts and the review follow it.

CREATE TABLE exercise_swaps (
  session_id uuid NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  exercise_key text NOT NULL,             -- the planned slot, e.g. 'w1-A-6'
  exercise_name text NOT NULL,            -- what was done instead
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (session_id, exercise_key)
);
