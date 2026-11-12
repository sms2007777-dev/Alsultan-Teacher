CREATE TABLE public.absence_deduction_settings (
 id smallint PRIMARY KEY DEFAULT 1 CHECK (id=1),
 letter_text text NOT NULL DEFAULT '',
 updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.absence_deduction_settings TO authenticated;
GRANT ALL ON public.absence_deduction_settings TO service_role;
ALTER TABLE public.absence_deduction_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin deduction settings" ON public.absence_deduction_settings FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE TABLE public.absence_deduction_decisions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 person_id uuid NOT NULL,
 is_staff boolean NOT NULL DEFAULT false,
 person_name text NOT NULL,
 national_id text NOT NULL DEFAULT '',
 specialty text NOT NULL DEFAULT '',
 school_name text NOT NULL DEFAULT '',
 principal_name text NOT NULL DEFAULT '',
 rank text NOT NULL DEFAULT '',
 grade text NOT NULL DEFAULT '',
 job_number text NOT NULL DEFAULT '',
 absence_dates date[] NOT NULL,
 decision_date date NOT NULL DEFAULT CURRENT_DATE,
 letter_text text NOT NULL,
 closing_text text NOT NULL DEFAULT '',
 created_by uuid NOT NULL DEFAULT auth.uid(),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.absence_deduction_decisions TO authenticated;
GRANT ALL ON public.absence_deduction_decisions TO service_role;
ALTER TABLE public.absence_deduction_decisions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin deduction decisions" ON public.absence_deduction_decisions FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE FUNCTION public.validate_absence_deduction() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE d date;
BEGIN
 IF cardinality(NEW.absence_dates) IS NULL OR cardinality(NEW.absence_dates)<1 THEN RAISE EXCEPTION 'Select absence dates'; END IF;
 IF EXISTS (SELECT 1 FROM unnest(NEW.absence_dates) x GROUP BY x HAVING count(*)>1) THEN RAISE EXCEPTION 'Duplicate absence date'; END IF;
 IF btrim(NEW.letter_text)='' OR btrim(NEW.person_name)='' THEN RAISE EXCEPTION 'Name and letter required'; END IF;
 IF TG_OP='INSERT' OR NEW.person_id IS DISTINCT FROM OLD.person_id OR NEW.is_staff IS DISTINCT FROM OLD.is_staff OR NEW.absence_dates IS DISTINCT FROM OLD.absence_dates THEN
 FOREACH d IN ARRAY NEW.absence_dates LOOP
 IF d IS NULL THEN RAISE EXCEPTION 'Invalid absence date'; END IF;
 IF NEW.is_staff THEN
 IF NOT EXISTS (SELECT 1 FROM public.staff_absences WHERE teacher_id=NEW.person_id AND absence_date=d) THEN RAISE EXCEPTION 'Missing staff absence'; END IF;
 ELSE
 IF NOT EXISTS (SELECT 1 FROM public.teacher_absences WHERE teacher_id=NEW.person_id AND absence_date=d) THEN RAISE EXCEPTION 'Missing teacher absence'; END IF;
 END IF;
 END LOOP;
 END IF;
 NEW.updated_at=now();
 RETURN NEW;
END $$;
CREATE TRIGGER absence_deduction_validation BEFORE INSERT OR UPDATE ON public.absence_deduction_decisions FOR EACH ROW EXECUTE FUNCTION public.validate_absence_deduction();