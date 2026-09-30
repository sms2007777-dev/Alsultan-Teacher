DO $$ DECLARE c text; BEGIN
FOR c IN SELECT conname FROM pg_constraint WHERE conrelid='public.teacher_lateness'::regclass AND contype='c' AND pg_get_constraintdef(oid) LIKE '%minutes > 0%' LOOP
EXECUTE format('ALTER TABLE public.teacher_lateness DROP CONSTRAINT %I', c); END LOOP; END $$;
ALTER TABLE public.teacher_lateness ADD CONSTRAINT teacher_lateness_minutes_check CHECK (minutes >= 0);