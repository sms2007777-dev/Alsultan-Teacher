ALTER TABLE public.school_profile
  ADD COLUMN IF NOT EXISTS print_dept text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS print_school text NOT NULL DEFAULT '';