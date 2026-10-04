ALTER TABLE public.pd_programs DROP CONSTRAINT IF EXISTS pd_programs_teacher_id_fkey;
ALTER TABLE public.pd_program_analyses DROP CONSTRAINT IF EXISTS pd_program_analyses_teacher_id_fkey;
COMMENT ON COLUMN public.pd_programs.teacher_id IS 'teachers.id or staff.id';