-- 1RMs that go up on their own from logged sets (lib/one-rm.ts), plus three more lifts.

ALTER TABLE settings
  ADD COLUMN power_clean_1rm numeric(6,1),
  ADD COLUMN pull_up_1rm numeric(6,1),          -- added load (kg) for one rep
  ADD COLUMN bss_1rm numeric(6,1),              -- kg per hand for one rep
  ADD COLUMN one_rm_since jsonb NOT NULL DEFAULT '{}'::jsonb;  -- { key: ISO time the 1RM was last typed }
