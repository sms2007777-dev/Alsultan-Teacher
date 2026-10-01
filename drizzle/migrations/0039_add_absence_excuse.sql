ALTER TABLE public.teacher_absences ADD COLUMN IF NOT EXISTS excused boolean NOT NULL DEFAULT false;
ALTER TABLE public.teacher_absences ADD COLUMN IF NOT EXISTS excuse_note text NOT NULL DEFAULT '';
ALTER TABLE public.staff_absences ADD COLUMN IF NOT EXISTS excused boolean NOT NULL DEFAULT false;
ALTER TABLE public.staff_absences ADD COLUMN IF NOT EXISTS excuse_note text NOT NULL DEFAULT '';