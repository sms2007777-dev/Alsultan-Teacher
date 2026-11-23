ALTER TABLE public.teacher_volunteering ADD COLUMN IF NOT EXISTS end_date date;
ALTER TABLE public.staff_volunteering ADD COLUMN IF NOT EXISTS end_date date;
ALTER TABLE public.teacher_volunteering ADD CONSTRAINT teacher_volunteering_date_order CHECK (end_date IS NULL OR (activity_date IS NOT NULL AND end_date >= activity_date));
ALTER TABLE public.staff_volunteering ADD CONSTRAINT staff_volunteering_date_order CHECK (end_date IS NULL OR (activity_date IS NOT NULL AND end_date >= activity_date));