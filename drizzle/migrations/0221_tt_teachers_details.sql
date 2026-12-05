ALTER TABLE public.tt_teachers
  ADD COLUMN IF NOT EXISTS short_name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS phone text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS color text NOT NULL DEFAULT '#1e3a8a',
  ADD COLUMN IF NOT EXISTS stage_ids uuid[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS subject_ids uuid[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS is_vacant boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS max_daily smallint,
  ADD COLUMN IF NOT EXISTS max_consecutive smallint,
  ADD COLUMN IF NOT EXISTS max_gaps smallint,
  ADD COLUMN IF NOT EXISTS rest_day smallint;
ALTER TABLE public.tt_teacher_availability ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'unavailable';