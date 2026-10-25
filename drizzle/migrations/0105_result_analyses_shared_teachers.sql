ALTER TABLE public.result_analyses ADD COLUMN IF NOT EXISTS teacher_ids uuid[] NOT NULL DEFAULT '{}';

CREATE OR REPLACE FUNCTION public.result_analyses_set_teachers() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE names text[];
BEGIN
  names := ARRAY(SELECT public.circ_norm(trim(x)) FROM unnest(string_to_array(coalesce(NEW.wizard->'info'->>'teacher',''), '،')) x WHERE trim(x) <> '');
  NEW.teacher_ids := coalesce(ARRAY(SELECT t.id FROM teachers t WHERE public.circ_norm(t.full_name) = ANY(names)), '{}');
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_result_analyses_teachers ON public.result_analyses;
CREATE TRIGGER trg_result_analyses_teachers BEFORE INSERT OR UPDATE ON public.result_analyses
FOR EACH ROW EXECUTE FUNCTION public.result_analyses_set_teachers();

UPDATE public.result_analyses SET updated_at = updated_at;

CREATE OR REPLACE FUNCTION public.my_teacher_ids() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(array_agg(id), '{}') FROM teachers
  WHERE user_id = auth.uid() OR (email IS NOT NULL AND lower(email) = lower(coalesce(auth.jwt()->>'email','')))
$$;

CREATE POLICY "shared teachers read" ON public.result_analyses FOR SELECT TO authenticated
USING (teacher_ids && public.my_teacher_ids());
CREATE POLICY "shared teachers update" ON public.result_analyses FOR UPDATE TO authenticated
USING (teacher_ids && public.my_teacher_ids()) WITH CHECK (teacher_ids && public.my_teacher_ids());