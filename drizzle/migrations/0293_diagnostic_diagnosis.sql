-- حد الإتقان: صف واحد يقرؤه المنسوبون ويعدّله المدير وحده.
CREATE TABLE public.diagnostic_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  mastery_threshold smallint NOT NULL DEFAULT 50 CHECK (mastery_threshold BETWEEN 1 AND 100),
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.diagnostic_settings (id) VALUES (true);
GRANT SELECT ON public.diagnostic_settings TO authenticated;
GRANT ALL ON public.diagnostic_settings TO service_role;
ALTER TABLE public.diagnostic_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "diagnostic settings read" ON public.diagnostic_settings FOR SELECT TO authenticated USING ((SELECT public.is_platform_member()) OR (SELECT public.diag_manage_all()));

CREATE OR REPLACE FUNCTION public.set_diagnostic_threshold(_value integer) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'تعديل حد الإتقان للمدير فقط' USING ERRCODE='42501'; END IF;
 IF _value IS NULL OR _value NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'الحد بين ١ و١٠٠' USING ERRCODE='22023'; END IF;
 UPDATE public.diagnostic_settings SET mastery_threshold=_value,updated_by=auth.uid(),updated_at=now() WHERE id;
 RETURN _value;
END $$;
REVOKE EXECUTE ON FUNCTION public.set_diagnostic_threshold(integer) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.set_diagnostic_threshold(integer) TO authenticated,service_role;

-- مجاميع إتقان كل ناتج لكل اختبار وفصل؛ درجة السؤال تُقسم على نواتجه، والدرجة غير المرصودة لا تدخل في البسط ولا المقام.
-- الوكيل ولجنة التحصيل والمدير يرون الكل، والمعلم فصوله ومواده فقط.
CREATE OR REPLACE FUNCTION public.diagnostic_outcome_summary(_year integer) RETURNS TABLE(test_id uuid,title text,list_id uuid,subject text,grade integer,section text,outcome_id uuid,prior boolean,number text,outcome_text text,earned numeric,possible numeric,students bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH me AS (SELECT auth.uid() IS NOT NULL ok, public.diag_manage_all() all_ok)
 SELECT a.id,a.title,t.list_id,a.subject,a.grade::int,s.section,(o->>'id')::uuid,(o->>'prior')::boolean,o->>'number',o->>'text',
  sum((at.scores->>(q->>'id'))::numeric/jsonb_array_length(q->'outcomes')),sum((q->>'marks')::numeric/jsonb_array_length(q->'outcomes')),count(DISTINCT s.student_id)
 FROM public.diagnostic_applications a JOIN public.diagnostic_tests t ON t.id=a.id CROSS JOIN me
 JOIN public.diagnostic_application_students s ON s.application_id=a.id
 JOIN public.diagnostic_attempts at ON at.application_id=a.id AND at.student_id=s.student_id
 CROSS JOIN LATERAL jsonb_array_elements(a.questions) q CROSS JOIN LATERAL jsonb_array_elements(q->'outcomes') o
 WHERE me.ok AND a.academic_year=_year AND jsonb_typeof(at.scores->(q->>'id'))='number'
  AND (me.all_ok OR EXISTS (SELECT 1 FROM public.diag_my_scopes() m WHERE m.list_id=t.list_id AND m.grade=t.grade AND public.diag_section_key(m.section)=s.section))
 GROUP BY a.id,a.title,t.list_id,a.subject,a.grade,s.section,o->>'id',o->>'prior',o->>'number',o->>'text'
$$;
REVOKE EXECUTE ON FUNCTION public.diagnostic_outcome_summary(integer) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.diagnostic_outcome_summary(integer) TO authenticated,service_role;
